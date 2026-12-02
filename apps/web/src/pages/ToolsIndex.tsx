import { Link } from "react-router-dom";
import { useTranslation } from "@iloathepdf/i18n";
import { TOOLS } from "@/tools/registry";
import { PreviewBadge } from "@/components/PreviewBadge";
import { DesktopOnlyBadge } from "@/components/DesktopOnlyBadge";
import { tintColor, tintWash } from "@/tools/tint";

export function ToolsIndex() {
  const { t } = useTranslation();
  const pdfTools = TOOLS.filter((t) => t.category === "pdf");
  const imageTools = TOOLS.filter((t) => t.category === "image");
  const documentTools = TOOLS.filter((t) => t.category === "document");

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-13">
      <h1 className="m-0 text-4xl font-semibold tracking-[-0.032em]">{t("All tools")}</h1>
      <p className="mt-2.5 max-w-[58ch] text-[15.5px] text-muted">
        {t(
          "Each one runs right here — pick a tool, drop a file, get a file. Twenty-two of the desktop app's twenty-four tools work in the browser, plus Compress images, which is browser-only for now; PDF to Excel and PDF to PDF/A need the desktop build.",
        )}
      </p>

      {[
        { label: t("PDF TOOLS"), tools: pdfTools },
        { label: t("IMAGE TOOLS"), tools: imageTools },
        { label: t("TO PDF"), tools: documentTools },
      ].map((group) => (
        <div key={group.label}>
          <div className="mt-9 flex items-center gap-3">
            <span className="font-mono text-[10.5px] font-bold tracking-[0.14em] text-faint">{group.label}</span>
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {group.tools.map((tool) => (
              <Link
                key={tool.slug}
                to={tool.status === "desktop-only" ? "/download" : `/tools/${tool.slug}`}
                className="rounded-[14px] border border-border p-5 transition-[border-color,box-shadow,transform] duration-150 ease-[var(--ease-out-strong)] hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)]"
                style={{ background: tintWash(tool.tint, 5) }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = tintColor(tool.tint);
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "";
                }}
              >
                <div className="flex items-start justify-between">
                  <tool.Icon className="size-5.5" />
                  {tool.status === "preview" && <PreviewBadge />}
                  {tool.status === "desktop-only" && <DesktopOnlyBadge />}
                </div>
                <div className="mt-3 text-[15px] font-semibold">{t(tool.name)}</div>
                <div className="mt-1 text-[13px] leading-relaxed text-muted">{t(tool.description)}</div>
                <div className="mt-3 font-mono text-[11px]" style={{ color: tintColor(tool.tint) }}>
                  {tool.status === "desktop-only" ? t("Desktop only →") : t("Open →")}
                </div>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
