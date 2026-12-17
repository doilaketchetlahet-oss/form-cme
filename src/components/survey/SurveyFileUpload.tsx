"use client";
import { useState, useRef } from "react";
import { motion } from "framer-motion";
import { Camera, ExternalLink, FileText, Loader2, Upload, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  buildSurveyUploadPath,
  classifySurveyUploadFile,
  getUploadDisplayName,
  hasPdfHeaderSignature,
  isPdfUploadUrl,
  resolveImageUploadMeta,
  SURVEY_UPLOAD_ACCEPT,
  SURVEY_UPLOAD_MAX_SIZE_MB,
} from "@/lib/survey-file-upload";

interface Props {
  surveyId: string;
  questionId: string;
  value: string; // URL of uploaded file
  onChange: (url: string) => void;
  accent?: string;
}

const MAX_WIDTH = 1200;
const QUALITY = 0.75;

async function compressImage(file: File): Promise<Blob> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        let { width, height } = img;
        if (width > MAX_WIDTH) {
          height = (height * MAX_WIDTH) / width;
          width = MAX_WIDTH;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            resolve(blob ?? file);
          },
          "image/jpeg",
          QUALITY
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export function SurveyFileUpload({ surveyId, questionId, value, onChange, accent = "#6366f1" }: Props) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    const classified = classifySurveyUploadFile(file);
    if (!classified.kind) {
      setError(classified.error);
      return;
    }

    setError(null);
    setUploading(true);

    try {
      if (classified.kind === "pdf") {
        const headerBuffer = await file.slice(0, 1024).arrayBuffer();
        if (!hasPdfHeaderSignature(headerBuffer)) {
          setError("Tệp PDF không hợp lệ hoặc bị hỏng. Vui lòng chọn tệp PDF khác.");
          return;
        }

        const path = buildSurveyUploadPath(surveyId, questionId, "pdf", {
          originalName: file.name,
        });
        const { error: uploadErr } = await supabase.storage
          .from("survey-uploads")
          .upload(path, file, { contentType: "application/pdf", upsert: false });

        if (uploadErr) {
          setError("Tải tệp PDF thất bại. Vui lòng thử lại.");
          console.error(uploadErr);
        } else {
          const { data } = supabase.storage.from("survey-uploads").getPublicUrl(path);
          setUploadedName(file.name);
          onChange(data.publicUrl);
        }
        return;
      }

      const compressed = await compressImage(file);
      const imageMeta = resolveImageUploadMeta(compressed.type || file.type);
      if (!imageMeta) {
        setError("Trình duyệt chưa hỗ trợ định dạng ảnh này. Vui lòng dùng JPG, PNG hoặc file PDF.");
        return;
      }

      const path = buildSurveyUploadPath(surveyId, questionId, "image", {
        ext: imageMeta.ext,
      });
      const { error: uploadErr } = await supabase.storage
        .from("survey-uploads")
        .upload(path, compressed, { contentType: imageMeta.contentType, upsert: false });

      if (uploadErr) {
        setError("Tải ảnh thất bại. Vui lòng thử lại.");
        console.error(uploadErr);
      } else {
        const { data } = supabase.storage.from("survey-uploads").getPublicUrl(path);
        setUploadedName(file.name);
        onChange(data.publicUrl);
      }
    } catch {
      setError("Lỗi khi xử lý tệp. Vui lòng thử lại.");
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = () => {
    setUploadedName("");
    setError(null);
    onChange("");
  };

  if (value) {
    if (isPdfUploadUrl(value)) {
      const displayName = uploadedName || getUploadDisplayName(value, "Tài liệu PDF");
      return (
        <div
          data-uploaded-kind="pdf"
          className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600">
              <FileText size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-800" title={displayName}>
                {displayName}
              </p>
              <p className="text-xs text-slate-500">Tệp PDF đã tải lên</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href={value}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 sm:flex-none"
            >
              <ExternalLink size={13} />
              Xem file
            </a>
            <button
              type="button"
              onClick={handleRemove}
              aria-label="Xóa tệp PDF"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      );
    }

    return (
      <div data-uploaded-kind="image" className="relative">
        <img src={value} alt="Uploaded" className="w-full max-h-48 object-cover rounded-xl border border-slate-200" />
        <button
          type="button"
          onClick={handleRemove}
          aria-label="Xóa ảnh"
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/95 border border-slate-200 flex items-center justify-center text-slate-600 hover:text-red-500 shadow-sm"
        >
          <X size={15} />
        </button>
      </div>
    );
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept={SURVEY_UPLOAD_ACCEPT}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = "";
        }}
        className="hidden"
      />
      <motion.button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        whileTap={{ scale: 0.98 }}
        className="w-full flex flex-col items-center gap-2 px-4 py-6 rounded-xl border-2 border-dashed transition-all disabled:opacity-60"
        style={{
          borderColor: `${accent}40`,
          background: `${accent}05`,
        }}
      >
        {uploading ? (
          <div className="flex flex-col items-center gap-2">
            <Loader2 size={24} className="animate-spin" style={{ color: accent }} />
            <span className="text-xs font-medium text-slate-600">Đang tải tệp lên...</span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${accent}15`, color: accent }}>
                <Camera size={20} />
              </div>
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${accent}15`, color: accent }}>
                <FileText size={20} />
              </div>
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${accent}15`, color: accent }}>
                <Upload size={20} />
              </div>
            </div>
            <span className="text-sm font-medium text-slate-700 text-center">
              Chụp ảnh, chọn ảnh hoặc tải file PDF
            </span>
            <span className="text-xs text-slate-500">
              JPG, PNG, PDF · Tối đa {SURVEY_UPLOAD_MAX_SIZE_MB}MB
            </span>
          </>
        )}
      </motion.button>
      {error && <p className="text-xs text-red-600 mt-1.5">{error}</p>}
    </div>
  );
}
