import React, { useState } from 'react';
import { BookmarkPlus, Check, Trash2, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

interface TemplateModalProps {
  open: boolean;
  onClose: () => void;
}

export const TemplateModal: React.FC<TemplateModalProps> = ({ open, onClose }) => {
  const templates = useAppStore((s) => s.templates);
  const applyTemplate = useAppStore((s) => s.applyTemplate);
  const saveCurrentAsTemplate = useAppStore((s) => s.saveCurrentAsTemplate);
  const deleteTemplate = useAppStore((s) => s.deleteTemplate);
  const showToast = useAppStore((s) => s.showToast);

  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    saveCurrentAsTemplate(name, desc);
    setName('');
    setDesc('');
    showToast('已保存当前纸张与排版配置为常用模板');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="text-sm font-bold text-slate-900">快捷排版模板与预设</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          <form
            onSubmit={handleSave}
            className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/50 p-3"
          >
            <p className="flex items-center gap-1.5 font-semibold text-blue-900">
              <BookmarkPlus className="h-4 w-4 text-blue-600" />
              保存当前版面为新模板
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="模板名称（如：A4 报销单双栏）"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="备注说明（可选）"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              保存到本机模板库
            </button>
          </form>

          <div className="space-y-2">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 hover:border-blue-300"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{tpl.name}</span>
                    {tpl.builtin && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                        内置
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{tpl.description}</p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {!tpl.builtin && (
                    <button
                      type="button"
                      onClick={() => deleteTemplate(tpl.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      applyTemplate(tpl);
                      showToast(`已应用模板「${tpl.name}」`);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-700"
                  >
                    <Check className="h-3 w-3" />
                    应用
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
