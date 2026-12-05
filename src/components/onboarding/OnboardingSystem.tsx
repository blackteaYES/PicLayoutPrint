import React, { useEffect, useLayoutEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  MousePointerClick,
  PartyPopper,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

interface TourStepDef {
  selector: string;
  title: string;
  badge: string;
  description: string;
  mobileTab?: 'assets' | 'paper' | 'layout' | 'export' | null;
  tabletDrawer?: 'assets' | 'inspector' | null;
}

const TOUR_STEPS: TourStepDef[] = [
  {
    selector: '[data-tour="step-import"]',
    badge: '第 1 关 · 导入素材',
    title: '导入本地图片或整个文件夹',
    description:
      '支持选择多张照片、整个目录（含子目录）或直接拖拽/粘贴截图。手头没图片？点击下方按钮一键加载演示图包！',
    mobileTab: 'assets',
    tabletDrawer: 'assets',
  },
  {
    selector: '[data-tour="step-layout"]',
    badge: '第 2 关 · 排版与寸数',
    title: '网格、几寸照片或自定义列宽',
    description:
      '右侧单页即可选纸张边距，并在「网格拼版」「几寸照片（1寸~8寸）」「自定义列宽」间一键切换，实时测算每页可放几张！',
    mobileTab: 'layout',
    tabletDrawer: 'inspector',
  },
  {
    selector: '[data-tour="step-canvas"]',
    badge: '第 3 关 · 拖拽换位与单图精修',
    title: '画布直接拖动互换位置',
    description:
      '按住纸张上的任意图片拖到另一张图上即可直接互换位置，且支持顶栏随时「撤销」；点击单图可旋转、裁剪或开启「文档去底灰」省墨增强。',
    mobileTab: null,
    tabletDrawer: null,
  },
  {
    selector: '[data-tour="step-preview"]',
    badge: '第 4 关 · 纯净预览',
    title: '导出前检查真实成片效果',
    description:
      '点击「纯净预览」自动去掉辅助虚线和选中框，支持单页放大与多页平铺总览，确保每一页完美无误。',
    mobileTab: null,
    tabletDrawer: null,
  },
  {
    selector: '[data-tour="step-export"]',
    badge: '第 5 关 · 导出与打印',
    title: '导出高清图片 / 矢量 PDF / 打印',
    description:
      '支持导出 300 DPI 高清 PNG/JPG（多页可打包 ZIP、手机可长按存相册）、无损矢量 PDF 或直接连打印机打印！',
    mobileTab: null,
    tabletDrawer: null,
  },
];

interface OnboardingSystemProps {
  onLoadSamples: () => Promise<void>;
}

export const OnboardingSystem: React.FC<OnboardingSystemProps> = ({
  onLoadSamples,
}) => {
  const onboardingStatus = useAppStore((s) => s.onboardingStatus);
  const onboardingStep = useAppStore((s) => s.onboardingStep);
  const deviceProfile = useAppStore((s) => s.deviceProfile);
  const assets = useAppStore((s) => s.assets);

  const startOnboarding = useAppStore((s) => s.startOnboarding);
  const skipOnboarding = useAppStore((s) => s.skipOnboarding);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const setOnboardingStep = useAppStore((s) => s.setOnboardingStep);
  const setMobileTab = useAppStore((s) => s.setMobileTab);
  const setTabletDrawer = useAppStore((s) => s.setTabletDrawer);

  const [targetRect, setTargetRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [celebrating, setCelebrating] = useState(false);

  const currentDef = TOUR_STEPS[onboardingStep] ?? TOUR_STEPS[0];

  // 自动联动跨端抽屉，确保目标元素进入可视 DOM
  useEffect(() => {
    if (onboardingStatus !== 'active') return;
    if (deviceProfile === 'mobile') {
      setMobileTab(currentDef.mobileTab ?? null);
    } else if (deviceProfile === 'tablet') {
      setTabletDrawer(currentDef.tabletDrawer ?? null);
    }
  }, [onboardingStatus, onboardingStep, deviceProfile, currentDef, setMobileTab, setTabletDrawer]);

  useLayoutEffect(() => {
    if (onboardingStatus !== 'active') {
      setTargetRect(null);
      return;
    }

    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      const el = document.querySelector(currentDef.selector) as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          const pad = 6;
          setTargetRect({
            x: Math.max(4, r.left - pad),
            y: Math.max(4, r.top - pad),
            w: Math.min(window.innerWidth - 8, r.width + pad * 2),
            h: Math.min(window.innerHeight - 8, r.height + pad * 2),
          });
          return;
        }
      }
      setTargetRect(null);
    };

    const t1 = window.setTimeout(measure, 120);
    const t2 = window.setTimeout(measure, 360);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);

    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [onboardingStatus, onboardingStep, currentDef, deviceProfile]);

  const handleFinish = () => {
    setMobileTab(null);
    setTabletDrawer(null);
    completeOnboarding();
    setCelebrating(true);
    window.setTimeout(() => setCelebrating(false), 3000);
  };

  // 计算 HUD 气泡卡片在屏幕上的安全位置，确保 PC/iPad/手机均不越界
  const getCardStyle = (): React.CSSProperties => {
    const cardW = Math.min(340, window.innerWidth - 24);
    if (!targetRect) {
      return {
        left: '50%',
        top: '50%',
        width: `${cardW}px`,
        transform: 'translate(-50%, -50%)',
      };
    }

    const spaceBelow = window.innerHeight - (targetRect.y + targetRect.h);
    const spaceAbove = targetRect.y;

    let top: number;
    if (spaceBelow >= 210) {
      top = targetRect.y + targetRect.h + 14;
    } else if (spaceAbove >= 210) {
      top = Math.max(12, targetRect.y - 205);
    } else {
      top = Math.max(12, window.innerHeight - 230);
    }

    const idealLeft = targetRect.x + targetRect.w / 2 - cardW / 2;
    const left = Math.max(12, Math.min(window.innerWidth - cardW - 12, idealLeft));

    return {
      left: `${left}px`,
      top: `${top}px`,
      width: `${cardW}px`,
    };
  };

  return (
    <div id="onboarding-overlay" className="no-print">
      {/* 1. 首次进入询问弹窗（可自由选择跳过） */}
      <AnimatePresence>
        {onboardingStatus === 'asking' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.06 } }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ scale: 0.92, y: 16, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            >
              <div className="bg-gradient-to-br from-slate-900 via-blue-950 to-blue-900 px-6 py-5 text-white">
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-blue-500/25 px-3 py-1 text-[11px] font-semibold text-blue-200 ring-1 ring-blue-400/30">
                  <Compass className="h-3.5 w-3.5" />
                  新手指引 · 30 秒速通
                </div>
                <h2 className="text-lg font-bold">欢迎使用 PicLayoutPrint</h2>
                <p className="mt-1 text-xs leading-relaxed text-blue-100/90">
                  一键读取本地图片/目录，在 A4 等纸张上按照片寸数或自定义各列尺寸智能拼版，支持导出高清图片、PDF 与直接打印。
                </p>
              </div>

              <div className="space-y-4 p-6">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  是否进入<strong>游戏式交互引导</strong>？我们将带您用 5 步快速上手（支持随时跳过或后续从右上角 <code className="rounded bg-slate-200 px-1">?</code> 重新开启）。
                </div>

                <div className="flex flex-col gap-2 sm:flex-row-reverse">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={startOnboarding}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700"
                  >
                    <Sparkles className="h-4 w-4" />
                    进入新手引导
                  </motion.button>
                  <button
                    type="button"
                    onClick={skipOnboarding}
                    className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    不用了，直接开始
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. 游戏式聚光灯高亮引导层 */}
      <AnimatePresence>
        {onboardingStatus === 'active' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 pointer-events-none"
          >
            {/* 全屏半透明遮罩 + SVG 动态聚光灯挖孔 */}
            <svg className="pointer-events-auto fixed inset-0 h-full w-full">
              <defs>
                <mask id="piclayout-spotlight-mask">
                  <rect width="100%" height="100%" fill="white" />
                  {targetRect && (
                    <motion.rect
                      initial={false}
                      animate={{
                        x: targetRect.x,
                        y: targetRect.y,
                        width: targetRect.w,
                        height: targetRect.h,
                      }}
                      transition={{ type: 'spring', stiffness: 280, damping: 28 }}
                      rx={12}
                      fill="black"
                    />
                  )}
                </mask>
              </defs>
              <rect
                width="100%"
                height="100%"
                fill="rgba(2, 6, 23, 0.62)"
                mask="url(#piclayout-spotlight-mask)"
              />
            </svg>

            {/* 聚光灯外发光边框与跳动指针 */}
            {targetRect && (
              <motion.div
                initial={false}
                animate={{
                  left: targetRect.x,
                  top: targetRect.y,
                  width: targetRect.w,
                  height: targetRect.h,
                }}
                transition={{ type: 'spring', stiffness: 280, damping: 28 }}
                className="pointer-events-none fixed rounded-xl ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.55)]"
              >
                <motion.div
                  animate={{ y: [0, -7, 0] }}
                  transition={{ repeat: Infinity, duration: 1.25, ease: 'easeInOut' }}
                  className="absolute -right-2 -top-3 flex h-8 w-8 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-lg"
                >
                  <MousePointerClick className="h-4 w-4" />
                </motion.div>
              </motion.div>
            )}

            {/* 游戏化任务卡片 HUD */}
            <motion.div
              key={onboardingStep}
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.2 }}
              style={getCardStyle()}
              className="pointer-events-auto fixed rounded-2xl border border-slate-700 bg-slate-900 p-4 text-white shadow-2xl"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300 ring-1 ring-amber-400/40">
                  {currentDef.badge}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {onboardingStep + 1} / {TOUR_STEPS.length}
                  </span>
                  <button
                    type="button"
                    title="跳过引导"
                    onClick={() => {
                      setMobileTab(null);
                      setTabletDrawer(null);
                      skipOnboarding();
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <h3 className="text-sm font-bold text-white">{currentDef.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {currentDef.description}
              </p>

              {/* Step 1 专属快捷体验按钮：零图片也可瞬间加载演示图库 */}
              {onboardingStep === 0 && assets.length === 0 && (
                <button
                  type="button"
                  onClick={onLoadSamples}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  一键加载 6 张演示图直接体验
                </button>
              )}

              {/* 进度条 */}
              <div className="mt-3 flex gap-1">
                {TOUR_STEPS.map((_, idx) => (
                  <div
                    key={idx}
                    className={`h-1 flex-1 rounded-full transition ${
                      idx <= onboardingStep ? 'bg-amber-400' : 'bg-slate-700'
                    }`}
                  />
                ))}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileTab(null);
                    setTabletDrawer(null);
                    skipOnboarding();
                  }}
                  className="text-[11px] text-slate-400 hover:text-white"
                >
                  跳过引导
                </button>

                <div className="flex items-center gap-1.5">
                  {onboardingStep > 0 && (
                    <button
                      type="button"
                      onClick={() => setOnboardingStep(onboardingStep - 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      上一步
                    </button>
                  )}

                  {onboardingStep < TOUR_STEPS.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setOnboardingStep(onboardingStep + 1)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300"
                    >
                      下一步
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleFinish}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      完成新手任务
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. 完成庆祝微动效 */}
      <AnimatePresence>
        {celebrating && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-2xl ring-1 ring-amber-400/50"
          >
            <PartyPopper className="h-4 w-4 text-amber-400" />
            <span>引导完成！祝您排版打印愉快</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
