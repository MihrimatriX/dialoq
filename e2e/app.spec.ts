import { test, expect, Browser, BrowserContext, Frame, Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** `npm run screenshots` (or SCREENSHOT_DIR=...) refreshes the README images. */
const SCREENSHOT_DIR =
  process.env.SCREENSHOT_DIR ||
  (process.env.npm_lifecycle_event === "screenshots" ? "docs/screenshots" : undefined);
if (SCREENSHOT_DIR) mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function shot(page: Page, name: string) {
  if (!SCREENSHOT_DIR) return;
  await page.waitForTimeout(400); // let animations settle
  await page.screenshot({ path: join(SCREENSHOT_DIR, `${name}.png`) });
}

interface Player {
  context: BrowserContext;
  page: Page;
  dialogs: string[];
}

async function newPlayer(browser: Browser): Promise<Player> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    permissions: ["microphone"],
    locale: "tr-TR",
  });
  const page = await context.newPage();
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    dialog.accept().catch(() => {});
  });
  return { context, page, dialogs };
}

async function onboard(
  { page }: Player,
  opts: { name: string; profession: string; bio: string; screenshots?: boolean },
) {
  await page.goto("/");
  await expect(page.getByText("Hemen Başla")).toBeVisible();
  if (opts.screenshots) await shot(page, "01-onboarding");

  await page.getByText("Hemen Başla").click();
  await page.getByPlaceholder("Örn: Ahmet").fill(opts.name);
  await page.getByText(opts.profession, { exact: true }).click();
  await page.getByPlaceholder("Kendinden kısaca bahset...").fill(opts.bio);
  if (opts.screenshots) await shot(page, "02-profile-setup");

  await page.getByText("Eşleşmeye Başla").click();
  await expect(page.getByText("Anında Eşleş")).toBeVisible();
  await expect(page.getByText("Çevrimiçi")).toBeVisible();
}

async function bridgeFrame(page: Page): Promise<Frame> {
  const handle = await page.locator('iframe[title="audio-bridge"]').elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error("audio bridge frame not found");
  return frame;
}

/** Bytes of remote audio actually received by the WebRTC engine on this page. */
async function inboundAudioBytes(page: Page): Promise<number> {
  const frame = await bridgeFrame(page);
  return frame.evaluate(async () => {
    const w = window as any;
    const connections: RTCPeerConnection[] = [];
    if (w.pc) connections.push(w.pc);
    if (w.peers) w.peers.forEach((entry: any) => connections.push(entry.pc));
    let bytes = 0;
    for (const pc of connections) {
      const stats = await pc.getStats();
      stats.forEach((report: any) => {
        if (report.type === "inbound-rtp" && report.kind === "audio") bytes += report.bytesReceived ?? 0;
      });
    }
    return bytes;
  });
}

async function expectAudioFlowing(page: Page) {
  await expect.poll(() => inboundAudioBytes(page), { timeout: 20_000 }).toBeGreaterThan(1_000);
}

test.describe("Vadiden", () => {
  let alice: Player;
  let bob: Player;

  // Side-by-side banner for the README, built from the screenshots above.
  test.afterAll(async ({ browser }) => {
    if (!SCREENSHOT_DIR) return;
    const shots = ["03-match", "04-match-proposal", "05-call", "07-room"];
    const images = shots
      .map((name) => {
        const data = readFileSync(join(SCREENSHOT_DIR, `${name}.png`)).toString("base64");
        return `<img src="data:image/png;base64,${data}">`;
      })
      .join("");
    const page = await browser.newPage({ viewport: { width: 1720, height: 900 }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><body style="margin:0;background:linear-gradient(135deg,#12131E,#1d1236 55%,#090A10);display:flex;gap:28px;justify-content:center;align-items:center;height:900px">
      <style>img{width:390px;border-radius:36px;border:6px solid #2a2c42;box-shadow:0 24px 60px rgba(0,0,0,.55)}</style>${images}</body></html>`);
    await page.screenshot({ path: join(SCREENSHOT_DIR, "overview.png") });
    await page.close();
  });

  test.beforeEach(async ({ browser }) => {
    alice = await newPlayer(browser);
    bob = await newPlayer(browser);
  });

  test.afterEach(async () => {
    await alice.context.close();
    await bob.context.close();
  });

  test("two users match, talk over WebRTC, become friends and hang up", async () => {
    await onboard(alice, {
      name: "Elif",
      profession: "Software",
      bio: "React Native ve kahve ☕",
      screenshots: true,
    });
    await onboard(bob, { name: "Mert", profession: "UI/UX", bio: "Figma'da yaşıyorum 🎨" });
    await shot(alice.page, "03-match");

    await alice.page.getByText("HIZLI EŞLEŞ").click();
    await expect(alice.page.getByText(/aranıyor/)).toBeVisible();
    await bob.page.getByText("HIZLI EŞLEŞ").click();

    // Proposal: both see each other, Alice accepts first.
    await expect(alice.page.getByText("EŞLEŞME BULUNDU!")).toBeVisible();
    await expect(alice.page.getByText("Mert")).toBeVisible();
    await expect(bob.page.getByText("Elif")).toBeVisible();
    await alice.page.getByText("Kabul Et", { exact: true }).click();
    await expect(bob.page.getByText("Karşı taraf kabul etti!")).toBeVisible();
    await shot(bob.page, "04-match-proposal");
    await bob.page.getByText("Kabul Et", { exact: true }).click();

    // Call: real audio has to flow both ways.
    await expect(alice.page.getByText("CANLI")).toBeVisible();
    await expect(bob.page.getByText("CANLI")).toBeVisible();
    await expectAudioFlowing(alice.page);
    await expectAudioFlowing(bob.page);

    // Friend request handshake.
    await alice.page.getByText("Arkadaş Ekle").click();
    await expect(alice.page.getByText("Gönderildi")).toBeVisible();
    await bob.page.getByText("Kabul Et", { exact: true }).click();
    await expect(alice.page.getByText("Arkadaş", { exact: true })).toBeVisible();
    await expect(bob.page.getByText("Arkadaş", { exact: true })).toBeVisible();

    // +30 s is applied on both phones.
    await bob.page.getByText("+30 sn").click();
    await expect(alice.page.getByText(/^01:[01]\d$/)).toBeVisible();

    // Mute state reaches the partner.
    await alice.page.getByLabel("Mikrofonu kapat").click();
    await expect(bob.page.getByText("Karşı tarafın mikrofonu kapalı")).toBeVisible();
    await alice.page.getByLabel("Mikrofonu aç").click();
    await expect(bob.page.getByText("Karşı tarafın mikrofonu kapalı")).toBeHidden();
    await shot(alice.page, "05-call");

    // Alice hangs up; Bob is told exactly once and lands back on the match tab.
    await alice.page.getByLabel("Görüşmeyi bitir").click();
    await expect(alice.page.getByText("Anında Eşleş")).toBeVisible();
    await expect(bob.page.getByText("Anında Eşleş")).toBeVisible();
    expect(bob.dialogs.filter((m) => m.includes("Görüşme Sonlandı"))).toHaveLength(1);
    expect(alice.dialogs).toHaveLength(0);

    // The friendship is persisted in the profile.
    await alice.page.getByText("Profil", { exact: true }).click();
    await expect(alice.page.getByText("BAĞLANTILARIM (1)")).toBeVisible();
    await expect(alice.page.getByText("Mert")).toBeVisible();
    await shot(alice.page, "08-profile");

    await alice.page.reload();
    await alice.page.getByText("Profil", { exact: true }).click();
    await expect(alice.page.getByText("BAĞLANTILARIM (1)")).toBeVisible();
  });

  test("rejecting a proposal informs the other user", async () => {
    await onboard(alice, { name: "Ayşe", profession: "Teacher", bio: "" });
    await onboard(bob, { name: "Can", profession: "Student", bio: "" });

    await alice.page.getByText("HIZLI EŞLEŞ").click();
    await bob.page.getByText("HIZLI EŞLEŞ").click();
    await expect(bob.page.getByText("EŞLEŞME BULUNDU!")).toBeVisible();
    await bob.page.getByText("Reddet").click();
    await expect(alice.page.getByText("Eşleşme reddedildi.")).toBeVisible();
    await expect(alice.page.getByText("EŞLEŞME BULUNDU!")).toBeHidden();
  });

  test("voice room: listener hears the host, raises a hand and is invited on stage", async () => {
    await onboard(alice, { name: "Zeynep", profession: "Marketing", bio: "Büyüme ve topluluk" });
    await onboard(bob, { name: "Emre", profession: "Student", bio: "" });

    await alice.page.getByText("Odalar", { exact: true }).click();
    await expect(alice.page.getByText("Yazılımcılar Sohbeti")).toBeVisible();
    await alice.page.getByText("Oda Oluştur").click();
    await alice.page.getByPlaceholder("Örn: Startup fikirleri konuşalım").fill("Girişimcilik Kahvesi");
    await alice.page.getByText("Girişimcilik", { exact: true }).click();
    await alice.page.getByText("Odayı Başlat").click();
    await expect(alice.page.getByText("⭐ Moderatör")).toBeVisible();

    await bob.page.getByText("Odalar", { exact: true }).click();
    await expect(bob.page.getByText("Girişimcilik Kahvesi")).toBeVisible();
    await shot(bob.page, "06-rooms");
    await bob.page.getByText("Girişimcilik Kahvesi").click();
    await expect(bob.page.getByText("👂 Dinleyici")).toBeVisible();

    // The listener receives the moderator's audio.
    await expect(bob.page.getByText("Ses bağlı · 1/1")).toBeVisible();
    await expectAudioFlowing(bob.page);

    // Hand raise -> moderator approves -> both are on stage and connected.
    await bob.page.getByText("El Kaldır").click();
    await expect(bob.page.getByText("✋ Sıra bekliyor")).toBeVisible();
    await expect(alice.page.getByText("EL KALDIRANLAR (1)")).toBeVisible();
    await alice.page.getByText("Kürsüye Al").click();
    await expect(bob.page.getByText("🎙️ Konuşmacı")).toBeVisible();
    await expect(alice.page.getByText("Ses bağlı · 1/1")).toBeVisible();
    await expect(bob.page.getByText("Ses bağlı · 1/1")).toBeVisible();
    await expectAudioFlowing(alice.page);
    await shot(alice.page, "07-room");

    // Leaving cleans up for everyone.
    await bob.page.getByText("Ayrıl").click();
    await expect(bob.page.getByText("Sesli Odalar")).toBeVisible();
    await expect(alice.page.getByText("KÜRSÜ (1/8)")).toBeVisible();
  });
});
