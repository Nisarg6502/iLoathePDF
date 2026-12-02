import type { SVGProps } from "react";

export function CompressIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-d)" strokeWidth="1.5" {...props}>
      <rect x="2.5" y="2.5" width="13" height="13" rx="1.2" />
      <path d="M5.5 5.5L8 8M8 8V5.6M8 8H5.6M12.5 12.5L10 10M10 10v2.4M10 10h2.4" />
    </svg>
  );
}

export function MergeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-a)" strokeWidth="1.5" {...props}>
      <rect x="1.5" y="2" width="5.5" height="4.5" rx="1" />
      <rect x="1.5" y="11.5" width="5.5" height="4.5" rx="1" />
      <rect x="11" y="6.5" width="5.5" height="5" rx="1" />
      <path d="M7 4.3h2.2V9h1.8M7 13.7h2.2V9" />
    </svg>
  );
}

export function SplitIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-b)" strokeWidth="1.5" {...props}>
      <rect x="2" y="2.5" width="5" height="13" rx="1" />
      <rect x="11" y="2.5" width="5" height="13" rx="1" />
      <path d="M9 1v3.5M9 7v3.5M9 13v3.5" />
    </svg>
  );
}

export function OrganizeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-c)" strokeWidth="1.5" {...props}>
      <rect x="2" y="2" width="6" height="6" rx="1" />
      <rect x="2" y="10" width="6" height="6" rx="1" />
      <rect x="10" y="10" width="6" height="6" rx="1" />
      <path d="M10 5h6M13 2v6" />
    </svg>
  );
}

export function PdfToImagesIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-e)" strokeWidth="1.5" {...props}>
      <rect x="2" y="2" width="8.5" height="11" rx="1" />
      <rect x="7.5" y="6.5" width="8.5" height="9.5" rx="1" />
      <circle cx="10.4" cy="9.6" r="1" />
    </svg>
  );
}

export function ImagesToPdfIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-f)" strokeWidth="1.5" {...props}>
      <rect x="2" y="3" width="8.5" height="8.5" rx="1" />
      <circle cx="4.8" cy="5.8" r="1" />
      <rect x="7.5" y="7" width="8.5" height="9" rx="1" />
    </svg>
  );
}

export function SignIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-h)" strokeWidth="1.5" {...props}>
      <rect x="2" y="2" width="14" height="14" rx="1.5" />
      <path d="M4.2 11.5c1-2.2 1.8-3.2 2.4-3.2s.6 1.4 1.2 1.4 1.4-2 2-2 .5 1.7 1.1 1.7 1-.9 2-1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.2 13.6h9.6" strokeLinecap="round" />
    </svg>
  );
}

export function ConvertImagesIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-g)" strokeWidth="1.5" {...props}>
      <rect x="2" y="2" width="7.5" height="7.5" rx="1" />
      <rect x="8.5" y="8.5" width="7.5" height="7.5" rx="1" />
      <path d="M11.6 5.6h3.4M14 3.2l1.4 2.4-1.4 2.4M6.4 12.4H3M5 14.8L3.6 12.4 5 10" />
    </svg>
  );
}

export function ProtectIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-i)" strokeWidth="1.5" {...props}>
      <rect x="3.5" y="8" width="11" height="7.5" rx="1.2" />
      <path d="M5.5 8V5.5a3.5 3.5 0 0 1 7 0V8" />
      <circle cx="9" cy="11.5" r="1" fill="var(--tint-i)" stroke="none" />
      <path d="M9 12.5v1.5" />
    </svg>
  );
}

export function WatermarkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-j)" strokeWidth="1.5" {...props}>
      <rect x="2.5" y="2.5" width="13" height="13" rx="1.2" />
      <path d="M6 12.5L12 5.5" strokeOpacity="0.5" />
      <path d="M9 9.5v-4M9 5.5l-1.3 1.3M9 5.5l1.3 1.3" strokeOpacity="0.5" />
    </svg>
  );
}

export function RedactIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-k)" strokeWidth="1.5" {...props}>
      <rect x="2.5" y="3.5" width="13" height="11" rx="1.2" />
      <rect x="4.5" y="8" width="9" height="3" fill="var(--tint-k)" stroke="none" />
    </svg>
  );
}

export function OcrIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-l)" strokeWidth="1.5" {...props}>
      <rect x="2.5" y="2.5" width="13" height="13" rx="1.2" />
      <path d="M5.5 6h4M5.5 9h7" strokeOpacity="0.5" />
      <circle cx="10.5" cy="12.5" r="2" />
      <path d="M12.2 14.2l1.6 1.6" strokeLinecap="round" />
    </svg>
  );
}

export function PdfToExcelIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-m)" strokeWidth="1.5" {...props}>
      <rect x="2.5" y="2.5" width="13" height="13" rx="1.2" />
      <path d="M2.5 7.5h13M2.5 12h13M7 2.5v13M12 2.5v13" strokeOpacity="0.5" />
    </svg>
  );
}

export function CompressImagesIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-n)" strokeWidth="1.5" {...props}>
      <rect x="2.5" y="2.5" width="13" height="13" rx="1.2" />
      <circle cx="6.5" cy="6.5" r="1.2" strokeOpacity="0.5" />
      <path d="M2.5 13l4-3.5 3 2.5 2-1.5 4 3" strokeOpacity="0.5" strokeLinejoin="round" />
      <path d="M12.5 2.5v4M10.8 4.8l1.7 1.7 1.7-1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CropIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-o)" strokeWidth="1.5" {...props}>
      <path d="M5 1.5v11.5h11.5M1.5 5H13V16.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function FlattenIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-p)" strokeWidth="1.5" {...props}>
      <path d="M9 2.5l6.5 3.2L9 9 2.5 5.7 9 2.5z" strokeLinejoin="round" />
      <path d="M2.5 9.2L9 12.5l6.5-3.3M2.5 12.7L9 16l6.5-3.3" strokeOpacity="0.5" strokeLinejoin="round" />
    </svg>
  );
}

export function RemoveHiddenDataIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-x)" strokeWidth="1.5" {...props}>
      <path d="M4 2.5h6.5L14 6v9.5H4z" strokeLinejoin="round" />
      <path d="M6.5 9h5M6.5 11.5h5M6.5 14h3" strokeOpacity="0.5" strokeDasharray="1.5 1.5" />
    </svg>
  );
}

export function RepairIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-y)" strokeWidth="1.5" {...props}>
      <path
        d="M12 2.7a3.6 3.6 0 0 0-4 4.9l-5 5a1.6 1.6 0 0 0 2.3 2.3l5-5a3.6 3.6 0 0 0 4.9-4l-2.1 2.1-2-.5-.5-2z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TxtToPdfIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-q)" strokeWidth="1.5" {...props}>
      <path d="M4 2.5h6.5L14 6v9.5H4z" strokeLinejoin="round" />
      <path d="M6.5 9h5M6.5 11.5h5M6.5 14h3" strokeOpacity="0.5" />
    </svg>
  );
}

export function CsvToPdfIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-r)" strokeWidth="1.5" {...props}>
      <rect x="2.5" y="3" width="13" height="12" rx="1.2" />
      <path d="M2.5 7h13M2.5 11h13M8 3v12" strokeOpacity="0.5" />
    </svg>
  );
}

export function HtmlToPdfIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-s)" strokeWidth="1.5" {...props}>
      <path d="M6.5 5L2.5 9l4 4M11.5 5l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.2 3.5L7.8 14.5" strokeOpacity="0.5" strokeLinecap="round" />
    </svg>
  );
}

export function ZipToPdfIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-t)" strokeWidth="1.5" {...props}>
      <rect x="3" y="2.5" width="12" height="13" rx="1.2" />
      <path d="M9 2.5v2.2M9 6.2v2M9 9.7v2" strokeLinecap="round" />
      <rect x="7.5" y="12" width="3" height="2.5" rx="0.6" strokeOpacity="0.5" />
    </svg>
  );
}

export function PdfaIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-u)" strokeWidth="1.5" {...props}>
      <path d="M9 2l6 2.2v4.6c0 3.4-2.4 5.8-6 7.2-3.6-1.4-6-3.8-6-7.2V4.2z" strokeLinejoin="round" />
      <path d="M6.4 9l1.9 1.9 3.4-3.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ReaderIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-v)" strokeWidth="1.5" {...props}>
      <path d="M2.5 4.5C4.5 3.3 7 3.3 9 4.8c2-1.5 4.5-1.5 6.5-.3v9.2c-2-1.2-4.5-1.2-6.5.3-2-1.5-4.5-1.5-6.5-.3z" strokeLinejoin="round" />
      <path d="M9 4.8v9.2" strokeOpacity="0.5" />
    </svg>
  );
}

export function ScanIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="var(--tint-w)" strokeWidth="1.5" {...props}>
      <path d="M2.5 6V3.5a1 1 0 011-1H6M12 2.5h2.5a1 1 0 011 1V6M15.5 12v2.5a1 1 0 01-1 1H12M6 15.5H3.5a1 1 0 01-1-1V12" strokeLinecap="round" />
      <path d="M5 9h8" strokeLinecap="round" />
    </svg>
  );
}
