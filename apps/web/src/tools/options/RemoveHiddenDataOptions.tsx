import type { OptionsPanelProps } from "@/tools/ToolConfig";
import { useTranslation } from "@iloathepdf/i18n";

export function RemoveHiddenDataOptions(_props: OptionsPanelProps) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg bg-accent-soft p-3 text-[11.5px] leading-relaxed text-on-accent">
      {t("Removes the author, the app that made it, dates, XMP metadata, earlier saved versions, attached files, scripts and the camera details and GPS location inside photos. What you can see on the page stays exactly as it is, links and form fields included. No options to configure.")}
    </div>
  );
}

export function RepairOptions(_props: OptionsPanelProps) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg bg-accent-soft p-3 text-[11.5px] leading-relaxed text-on-accent">
      {t("Rebuilds the file's internal index and copies everything that can still be read into a clean PDF. If that fails, the pages are redrawn as pictures, so their text can no longer be selected. No options to configure.")}
    </div>
  );
}
