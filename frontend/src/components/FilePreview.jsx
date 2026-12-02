import { useEffect, useRef, useState } from "react";
import { fetchFileBlob } from "../api/client";

function previewKind(file, blobType) {
  const type = (file.content_type || blobType || "").toLowerCase();
  const name = (file.original_filename || "").toLowerCase();
  if (type.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp)$/.test(name)) return "image";
  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (
    type.startsWith("text/") ||
    type === "application/json" ||
    /\.(txt|csv|json|md)$/.test(name)
  ) {
    return "text";
  }
  return "other";
}

export default function FilePreview({ file }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const urlRef = useRef("");

  function close() {
    setOpen(false);
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = "";
    }
    setUrl("");
    setText("");
    setKind("");
    setError("");
  }

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function openPreview() {
    setOpen(true);
    setLoading(true);
    setError("");
    try {
      const blob = await fetchFileBlob(file.id);
      const nextKind = previewKind(file, blob.type);
      setKind(nextKind);
      if (nextKind === "text") {
        setText(await blob.text());
      } else if (nextKind !== "other") {
        const objectUrl = URL.createObjectURL(blob);
        urlRef.current = objectUrl;
        setUrl(objectUrl);
      }
    } catch (err) {
      setError(err.message || "Could not open file");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button className="text-link file-link" type="button" onClick={openPreview}>
        {file.original_filename}
      </button>
      {open && (
        <div className="preview-backdrop" onMouseDown={close}>
          <div
            className="preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={file.original_filename}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="preview-bar">
              <strong>{file.original_filename}</strong>
              <button className="btn btn-secondary btn-small" type="button" onClick={close}>
                Close
              </button>
            </div>
            <div className="preview-stage">
              {loading && <p className="empty">Opening document…</p>}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              {!loading && !error && kind === "image" && url && (
                <img src={url} alt={file.original_filename} />
              )}
              {!loading && !error && kind === "pdf" && url && (
                <iframe title={file.original_filename} src={url} />
              )}
              {!loading && !error && kind === "text" && <pre className="preview-text">{text}</pre>}
              {!loading && !error && kind === "other" && (
                <p className="empty">
                  This file type cannot be shown in the page. Images, PDFs, and text files open here.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
