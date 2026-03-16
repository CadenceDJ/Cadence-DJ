"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";
import Image from "next/image";
import { toast } from "@/lib/use-toast";

interface AvatarUploadModalProps {
  open: boolean;
  onClose: () => void;
  onUpload: (file: File) => Promise<void>;
  googleImage?: string | null;
  uploading: boolean;
}

/** Crop the image to a square using canvas. */
async function cropImage(imageSrc: string, crop: Area): Promise<File> {
  const image = new window.Image();
  image.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = reject;
    image.src = imageSrc;
  });

  const canvas = document.createElement("canvas");
  const size = 512;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    size,
    size,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error("Canvas to blob failed"));
        resolve(new File([blob], "avatar.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  });
}

export default function AvatarUploadModal({
  open,
  onClose,
  onUpload,
  googleImage,
  uploading,
}: AvatarUploadModalProps) {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedArea, setCroppedArea] = useState<Area | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const onCropComplete = useCallback((_: Area, croppedPixels: Area) => {
    setCroppedArea(croppedPixels);
  }, []);

  function handleFile(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image must be under 2 MB");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      toast.error("Only JPEG, PNG, WebP, and GIF images are allowed");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageSrc(reader.result as string);
    reader.readAsDataURL(file);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSave() {
    if (!imageSrc || !croppedArea) return;
    const file = await cropImage(imageSrc, croppedArea);
    await onUpload(file);
    handleReset();
  }

  function handleReset() {
    setImageSrc(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCroppedArea(null);
    setDragOver(false);
  }

  function handleClose() {
    handleReset();
    onClose();
  }

  // Escape key to close
  useEffect(() => {
    if (!open) return;
    function handler(e: KeyboardEvent) {
      if (e.key === "Escape") handleClose();
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus trap
  const modalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function handler(e: KeyboardEvent) {
      if (e.key !== "Tab" || !modalRef.current) return;
      const focusable = modalRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60" onClick={handleClose} aria-hidden="true" />

      {/* Modal */}
      <div ref={modalRef} role="dialog" aria-modal="true" aria-label="Upload profile picture" className="relative w-full max-w-sm bg-bg-elevated border border-border-default rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">
            {imageSrc ? "Crop your photo" : "Upload a profile picture"}
          </h3>
          <button
            onClick={handleClose}
            className="text-text-3 hover:text-text-1 transition-colors"
            aria-label="Close"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {imageSrc ? (
          /* Crop view */
          <div>
            <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-black/20">
              <Cropper
                image={imageSrc}
                crop={crop}
                zoom={zoom}
                aspect={1}
                cropShape="round"
                showGrid={false}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
              />
            </div>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="mt-3 w-full accent-[var(--color-accent-pink)]"
            />
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => { setImageSrc(null); setCrop({ x: 0, y: 0 }); setZoom(1); }}
                className="flex-1 rounded-full py-2 text-xs font-medium border border-border-default text-text-2 hover:bg-bg-hover transition-colors"
              >
                Back
              </button>
              <button
                onClick={handleSave}
                disabled={uploading}
                className="flex-1 rounded-full py-2 text-xs font-semibold text-white bg-accent-pink shadow-lg transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {uploading ? "Uploading..." : "Save"}
              </button>
            </div>
          </div>
        ) : (
          /* Drop zone + options */
          <div>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`
                relative flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed
                py-10 cursor-pointer transition-colors
                ${dragOver
                  ? "border-accent-pink bg-accent-pink/5"
                  : "border-border-default hover:border-accent-pink/40 hover:bg-bg-hover"
                }
              `}
            >
              <svg className="h-8 w-8 text-text-3" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z" />
              </svg>
              <p className="text-xs text-text-2">
                Drag &amp; drop or <span className="text-accent-pink font-medium">browse</span>
              </p>
              <p className="text-[10px] text-text-3">
                JPEG, PNG, WebP, or GIF — max 2 MB
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileInput}
                className="hidden"
              />
            </div>

            {/* Google import option */}
            {googleImage && (
              <button
                onClick={async () => {
                  // Fetch the Google image, create a blob, and set it as imageSrc for cropping
                  try {
                    const res = await fetch(`/api/account/avatar/proxy?url=${encodeURIComponent(googleImage)}`);
                    if (!res.ok) throw new Error();
                    const blob = await res.blob();
                    const reader = new FileReader();
                    reader.onload = () => setImageSrc(reader.result as string);
                    reader.readAsDataURL(blob);
                  } catch {
                    toast.error("Could not load Google profile picture");
                  }
                }}
                className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-border-default py-2.5 text-xs text-text-2 hover:bg-bg-hover transition-colors"
              >
                <Image src={googleImage} alt="Google profile picture" width={20} height={20} className="rounded-full" />
                Use Google profile picture
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
