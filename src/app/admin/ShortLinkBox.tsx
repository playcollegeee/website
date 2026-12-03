import CopyButton from "@/components/CopyButton";
import { shortUrl, shortUrlText, type ShortLink } from "@/lib/shortLinks";

// 後台：一個縮網址＋QR 碼（預覽、複製、下載 PNG／SVG 做海報）
export default function ShortLinkBox({ link, name, compact }: { link: ShortLink | undefined; name: string; compact?: boolean }) {
  if (!link) return <p className="hint">縮網址還沒建立（請先執行 migration 0031）。</p>;
  const url = shortUrl(link.code);
  const q = (format: "png" | "svg", download?: boolean) =>
    `/admin/qr?code=${link.code}&format=${format}${download ? `&download=${encodeURIComponent(name)}` : ""}`;
  return (
    <div className={`sl-box ${compact ? "sl-compact" : ""}`}>
      <a href={q("png")} target="_blank" rel="noopener noreferrer" className="sl-qr" title="開新分頁看大張 QR 碼">
        <img src={q("svg")} alt={`${name} 報名網址 QR 碼`} width={compact ? 96 : 140} height={compact ? 96 : 140} loading="lazy" />
      </a>
      <div className="sl-info">
        <a href={url} target="_blank" rel="noopener noreferrer" className="sl-url">{shortUrlText(link.code)}</a>
        <div className="sl-actions">
          <CopyButton text={url} label="複製縮網址" />
          <a className="btn btn-sm" href={q("png", true)} download>下載 QR（PNG）</a>
          <a className="btn btn-sm" href={q("svg", true)} download>下載 QR（SVG）</a>
        </div>
        <p className="hint sl-clicks">
          已被點開或掃描 {link.clicks} 次{link.last_click_at ? `・最近一次 ${new Date(link.last_click_at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}` : ""}
        </p>
      </div>
    </div>
  );
}
