/**
 * Adding the extension, played out once for Chrome and once for Edge: the
 * store's button, the browser's "Add extension" question, then pinning the
 * button to the toolbar from the Extensions menu (a pin in Chrome, an eye in
 * Edge).
 *
 * The browsers' own words (Add to Chrome, Add extension, Manage your
 * downloads...) are what they show for this extension. The only install-time
 * warning is "Manage your downloads": every other permission it asks for
 * shows none (see apps/extension/src/manifest.ts).
 */
import type { ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Trans, useTranslation } from "@iloathepdf/i18n";

import { CHROME_STORE, EDGE_STORE, type StoreBrowser } from "@/lib/extensionStores";
import {
  BrowserBar,
  Cursor,
  DemoSection,
  EASE_OUT,
  ExtIcon,
  MenuFiller,
  PuzzleIcon,
  SceneTabs,
  Stage,
  StepList,
  inStep,
  popIn,
  useDemoLoop,
  type Frame,
} from "./DemoKit";

const W = 600;
const H = 340;
const PAGE_TOP = 66;
const NAME = "iLoathePDF: fit files to forms";

// Click targets, in stage pixels (measured from the rendered stage).
const STORE_BUTTON: [number, number] = [499, 154];
const ADD_EXTENSION: [number, number] = [314, 188];
const PUZZLE: [number, number] = [521, 48];
const PIN: [number, number] = [537, 155];
const EXT_ICON: [number, number] = [550, 48];

interface InstallFrame extends Frame {
  cursor: [number, number];
  pressed?: boolean;
  hover?: "store" | "add" | "pin";
  dialog?: boolean;
  installed?: boolean;
  menu?: boolean;
  pinned?: boolean;
  tooltip?: boolean;
}

function framesFor(): InstallFrame[] {
  return [
    ...inStep<InstallFrame>(0, [
      { cursor: [300, 300], dur: 800 },
      { cursor: STORE_BUTTON, hover: "store", dur: 750 },
      { cursor: STORE_BUTTON, hover: "store", pressed: true, dur: 140 },
    ]),
    ...inStep<InstallFrame>(1, [
      { cursor: STORE_BUTTON, dialog: true, dur: 650 },
      { cursor: ADD_EXTENSION, dialog: true, hover: "add", dur: 800 },
      { cursor: ADD_EXTENSION, dialog: true, hover: "add", pressed: true, dur: 140 },
      { cursor: ADD_EXTENSION, installed: true, dur: 900 },
    ]),
    ...inStep<InstallFrame>(2, [
      { cursor: PUZZLE, installed: true, dur: 750 },
      { cursor: PUZZLE, installed: true, pressed: true, dur: 140 },
      { cursor: PUZZLE, installed: true, menu: true, dur: 500 },
      { cursor: PIN, installed: true, menu: true, hover: "pin", dur: 750 },
      { cursor: PIN, installed: true, menu: true, hover: "pin", pressed: true, dur: 140 },
      { cursor: PIN, installed: true, menu: true, pinned: true, dur: 800 },
      { cursor: [EXT_ICON[0] - 6, EXT_ICON[1] + 4], installed: true, pinned: true, tooltip: true, dur: 2600 },
      { cursor: [430, 260], installed: true, pinned: true, dur: 600 },
    ]),
  ];
}

const FRAMES = framesFor();
const BROWSERS: { id: StoreBrowser; tab: string; address: string }[] = [
  { id: "chrome", tab: "Chrome", address: "chromewebstore.google.com/detail/iloathepdf" },
  { id: "edge", tab: "Edge", address: "microsoftedge.microsoft.com/addons/detail/iloathepdf" },
];
const SCENE_FRAMES = BROWSERS.map(() => FRAMES);

/** Chrome pins with a pin, Edge with an eye ("Show in toolbar"). */
function PinIcon({ browser, on }: { browser: StoreBrowser; on: boolean }) {
  const color = on ? "#1a73e8" : "currentColor";
  return browser === "chrome" ? (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M10 2l4 4-1.5.5-2.5 2.5.5 3-1 1L6.5 10 3 13.5M6.5 10L3.5 7l1-1 3 .5L10 4z"
        fill={on ? color : "none"}
        stroke={color}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" fill="none" stroke={color} strokeWidth="1.3" />
      <circle cx="8" cy="8" r="2" fill={on ? color : "none"} stroke={color} strokeWidth="1.3" />
    </svg>
  );
}

function StorePage({ browser, frame }: { browser: StoreBrowser; frame: InstallFrame }) {
  const { t } = useTranslation();
  const label = frame.installed
    ? browser === "chrome"
      ? t("Remove from Chrome")
      : t("Remove")
    : browser === "chrome"
      ? t("Add to Chrome")
      : t("Get");
  const shape = browser === "chrome" ? "rounded-full" : "rounded-md";
  const ink = "text-[oklch(0.3_0.01_70)]";
  return (
    <div className="absolute inset-0">
      <div className="flex h-[40px] items-center justify-between border-b border-[var(--paper-line)] px-10">
        <span className="flex items-center gap-2">
          <span className="size-[18px] rounded-[5px] bg-[var(--paper-line)]" />
          <span className="h-[7px] w-[92px] rounded-full bg-[var(--paper-line)]" />
        </span>
        <span className="h-[22px] w-[170px] rounded-full border border-[var(--paper-line)]" />
      </div>
      <div className="flex items-center gap-4 px-10 pt-5">
        <ExtIcon size={52} />
        <div className="min-w-0 flex-1">
          <div className={`text-[16px] font-semibold tracking-[-0.01em] ${ink}`}>{NAME}</div>
          <div className="mt-0.5 text-[11px] text-[oklch(0.5_0.01_70)]">iloathepdf.com</div>
          <span className="mt-2 block h-[6px] w-[120px] rounded-full bg-[var(--paper-line)]" />
        </div>
        <span
          className={`flex h-[34px] min-w-[118px] items-center justify-center px-4 text-[12.5px] font-semibold transition-[filter,background-color,color] duration-150 ${shape} ${
            frame.installed
              ? "border border-[oklch(0.8_0.01_70)] bg-white text-[oklch(0.4_0.01_70)]"
              : `bg-[#1a73e8] text-white ${frame.hover === "store" ? "brightness-110" : ""}`
          }`}
        >
          {label}
        </span>
      </div>
      <div className="mx-10 mt-5 h-px bg-[var(--paper-line)]" />
      <div className="mt-5 flex gap-4 px-10">
        {[40, 200, 300].map((hue) => (
          <div key={hue} className="h-[84px] flex-1 overflow-hidden rounded-md border border-[var(--paper-line)] bg-white p-2.5">
            <span className="block h-[6px] w-2/3 rounded-full" style={{ background: `oklch(0.8 0.07 ${hue})` }} />
            <span className="mt-2 block h-[38px] rounded" style={{ background: `oklch(0.93 0.03 ${hue})` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function AddDialog({ browser, hover }: { browser: StoreBrowser; hover: boolean }) {
  const { t } = useTranslation();
  return (
    <motion.div
      {...popIn}
      className="absolute z-30 w-[320px] rounded-xl border border-border bg-surface p-4 text-text shadow-[0_16px_40px_-10px_rgb(0_0_0/0.45)]"
      style={{ left: 140, top: 70, transformOrigin: "30% 0" }}
    >
      <div className="flex items-start gap-2.5">
        <ExtIcon size={20} />
        <div className="text-[13px] font-semibold leading-snug">
          {browser === "chrome" ? t("Add \"{{name}}\"?", { name: NAME }) : t("Add \"{{name}}\" to Microsoft Edge?", { name: NAME })}
        </div>
      </div>
      <div className="mt-3 pl-[30px] text-[11.5px] text-muted">
        {t("It can:")}
        <div className="mt-1 flex items-center gap-1.5 text-text">
          <span className="size-1 rounded-full bg-muted" />
          {t("Manage your downloads")}
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <span
          className={`rounded-full bg-[#1a73e8] px-3.5 py-1.5 text-[11.5px] font-semibold text-white transition-[filter] duration-150 ${hover ? "brightness-110" : ""}`}
        >
          {t("Add extension")}
        </span>
        <span className="rounded-full border border-border px-3.5 py-1.5 text-[11.5px] font-semibold text-muted">{t("Cancel")}</span>
      </div>
    </motion.div>
  );
}

function ExtensionsMenu({ browser, frame }: { browser: StoreBrowser; frame: InstallFrame }) {
  const { t } = useTranslation();
  const hover = "bg-[color-mix(in_oklab,var(--text)_9%,transparent)]";
  return (
    <motion.div
      {...popIn}
      className="absolute z-30 w-[268px] rounded-xl border border-border bg-surface py-2 text-text shadow-[0_16px_40px_-10px_rgb(0_0_0/0.45)]"
      style={{ left: 292, top: 70, transformOrigin: "85% 0" }}
    >
      <div className="px-3.5 pb-2 pt-1 text-[12.5px] font-semibold">{t("Extensions")}</div>
      <div className="h-px bg-border" />
      <div className="flex h-[30px] items-center gap-2.5 px-3.5 text-faint">
        <span className="size-[14px] rounded-[4px] bg-surface-3" />
        <span className="h-[6px] w-[110px] flex-1 rounded-full bg-surface-3" />
        <PinIcon browser={browser} on={false} />
      </div>
      <div className="flex h-[30px] items-center gap-2.5 px-3.5">
        <ExtIcon size={14} />
        <span className="flex-1 truncate text-[12px]">{NAME}</span>
        <span className={`-mr-1 grid size-6 place-items-center rounded-md text-faint ${frame.hover === "pin" ? hover : ""}`}>
          <PinIcon browser={browser} on={!!frame.pinned} />
        </span>
      </div>
      <div className="my-1 h-px bg-border" />
      <MenuFiller widths={[120]} />
    </motion.div>
  );
}

export function InstallDemo({ intro, initialBrowser = "chrome" }: { intro: ReactNode; initialBrowser?: StoreBrowser }) {
  const { t } = useTranslation();
  const { ref, scene: sceneIndex, frame, setScene } = useDemoLoop(
    SCENE_FRAMES,
    Math.max(0, BROWSERS.findIndex((b) => b.id === initialBrowser)),
  );
  const browser = BROWSERS[sceneIndex];
  const link = "font-medium text-accent";

  const steps =
    browser.id === "chrome"
      ? [
          <Trans
            key="open"
            i18nKey="Open <a>iLoathePDF in the Chrome Web Store</a> and click Add to Chrome."
            components={{ a: <a href={CHROME_STORE} className={link} /> }}
          />,
          t("Click Add extension. The only thing it asks for is to manage your downloads, so it can save the files it makes."),
          t("Click the puzzle-piece button on the toolbar, then the pin next to iLoathePDF, so its button stays in view."),
        ]
      : [
          <Trans
            key="open"
            i18nKey="Open <a>iLoathePDF on Microsoft Edge Add-ons</a> and click Get."
            components={{ a: <a href={EDGE_STORE} className={link} /> }}
          />,
          t("Click Add extension. The only thing it asks for is to manage your downloads, so it can save the files it makes."),
          t("Click the puzzle-piece button on the toolbar, then the eye next to iLoathePDF, so its button stays in view."),
        ];

  const demo = (
    <div ref={ref} className="flex w-full max-w-[600px] flex-col gap-3">
      <div
        role="img"
        aria-label={t("Animation: adding the extension from the browser's store, confirming, and pinning its button to the toolbar.")}
        className="overflow-hidden rounded-2xl border border-border bg-bg shadow-[var(--shadow-card)]"
      >
        <Stage width={W} height={H}>
          <div className="absolute inset-0 bg-surface">
            <BrowserBar address={browser.address}>
              <PuzzleIcon className="mx-1" />
              <span className="relative grid size-4 place-items-center">
                <AnimatePresence>
                  {frame.pinned ? (
                    <motion.span
                      key="pinned"
                      initial={{ opacity: 0, transform: "scale(0.6)" }}
                      animate={{ opacity: 1, transform: "scale(1)" }}
                      exit={{ opacity: 0, transition: { duration: 0.12 } }}
                      transition={{ type: "spring", duration: 0.4, bounce: 0.3 }}
                      className="relative"
                    >
                      <ExtIcon />
                      <motion.span
                        initial={{ opacity: 0.7, transform: "scale(0.8)" }}
                        animate={{ opacity: 0, transform: "scale(2.2)" }}
                        transition={{ duration: 0.9, ease: EASE_OUT, delay: 0.1 }}
                        className="absolute inset-0 rounded-[5px] border-2 border-accent"
                      />
                    </motion.span>
                  ) : null}
                </AnimatePresence>
              </span>
              <span className="grid size-5 place-items-center">
                <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M8 2v8.5M4.5 7l3.5 3.5L11.5 7M3 13.5h10" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </span>
            </BrowserBar>
            <div className="absolute inset-x-0 bottom-0 overflow-hidden bg-[var(--paper)]" style={{ top: PAGE_TOP }}>
              <StorePage browser={browser.id} frame={frame} />
              <AnimatePresence>
                {frame.dialog ? (
                  <motion.div
                    key="backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-20 bg-black/15"
                  />
                ) : null}
              </AnimatePresence>
            </div>
            <AnimatePresence>{frame.dialog ? <AddDialog key="dialog" browser={browser.id} hover={frame.hover === "add"} /> : null}</AnimatePresence>
            <AnimatePresence>{frame.menu ? <ExtensionsMenu key="menu" browser={browser.id} frame={frame} /> : null}</AnimatePresence>
            <AnimatePresence>
              {frame.tooltip ? (
                <motion.div
                  key="tooltip"
                  initial={{ opacity: 0, transform: "translateY(-3px)" }}
                  animate={{ opacity: 1, transform: "translateY(0px)" }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: EASE_OUT, delay: 0.35 }}
                  className="absolute right-3 z-40 rounded-md bg-[oklch(0.25_0.01_70)] px-2 py-1 text-[11px] text-white shadow-lg"
                  style={{ top: 70 }}
                >
                  {NAME}
                </motion.div>
              ) : null}
            </AnimatePresence>
            <Cursor x={frame.cursor[0]} y={frame.cursor[1]} pressed={frame.pressed} />
          </div>
        </Stage>
      </div>
      <SceneTabs label={t("Pick a browser")} scenes={BROWSERS.map((b) => b.tab)} current={sceneIndex} onPick={setScene} />
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <DemoSection
        intro={intro}
        demo={demo}
        steps={
          <>
            <StepList label={t("Steps")} steps={steps} active={frame.step ?? 0} />
            <p className="mt-4 px-3 text-[13px] leading-relaxed text-muted">
              {t(
                "If Chrome shows \"Proceed with caution\", that is Enhanced Safe Browsing being careful with an extension that is new to the store. Click Continue to install.",
              )}
            </p>
          </>
        }
      />
    </MotionConfig>
  );
}
