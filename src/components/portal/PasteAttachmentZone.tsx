import React, { useRef, useState } from 'react';
import { Paperclip, Image as ImageIcon, FileText, X, Loader2, ClipboardPaste } from 'lucide-react';
import type { ClientRequestAttachment } from '../../utils/clientRequests';

interface PasteAttachmentZoneProps {
    attachments: ClientRequestAttachment[];
    uploadingCount: number;
    onFilesSelected: (files: File[]) => void;
    onRemove: (path: string) => void;
    compact?: boolean;
    hintText?: string;
}

function formatBytes(bytes: number): string {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PasteAttachmentZone({
    attachments,
    uploadingCount,
    onFilesSelected,
    onRemove,
    compact = false,
    hintText = 'Pega capturas directo con Ctrl + V, arrastra archivos aquí o haz clic',
}: PasteAttachmentZoneProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [isDragging, setIsDragging] = useState(false);

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length > 0) onFilesSelected(files);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length > 0) onFilesSelected(files);
        e.target.value = '';
    };

    return (
        <div className="space-y-2">
            <div
                onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`group rounded-xl border border-dashed transition-all cursor-pointer select-none ${
                    isDragging
                        ? 'border-slate-900 bg-slate-100/90'
                        : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
                } ${compact ? 'px-3 py-2' : 'px-4 py-3.5'}`}
            >
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
                    onChange={handleFileChange}
                    className="hidden"
                />
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-slate-600 group-hover:text-slate-900">
                            {uploadingCount > 0 ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <ClipboardPaste className="w-3.5 h-3.5" />
                            )}
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-700 truncate">
                                {uploadingCount > 0
                                    ? `Subiendo ${uploadingCount} archivo${uploadingCount > 1 ? 's' : ''}...`
                                    : hintText}
                            </p>
                            {!compact && (
                                <p className="text-[11px] text-slate-400">
                                    Imágenes (PNG, JPG, WebP), PDF, Excel, Word o ZIP · máx. 15 MB
                                </p>
                            )}
                        </div>
                    </div>
                    <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-600">
                        <Paperclip className="w-3 h-3" />
                        Adjuntar
                    </span>
                </div>
            </div>

            {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {attachments.map((att) => {
                        const isImage = att.mime_type?.startsWith('image/');
                        return (
                            <div
                                key={att.path}
                                className="relative group flex items-center gap-2 pl-1.5 pr-2 py-1.5 rounded-lg border border-slate-200 bg-white max-w-[220px]"
                            >
                                {isImage && att.signed_url ? (
                                    <img
                                        src={att.signed_url}
                                        alt={att.name}
                                        className="w-8 h-8 rounded object-cover border border-slate-100 shrink-0"
                                    />
                                ) : (
                                    <div className="w-8 h-8 rounded bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                                        {isImage ? <ImageIcon className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                                    </div>
                                )}
                                <div className="min-w-0 flex-1">
                                    <p className="text-[11px] font-medium text-slate-700 truncate">{att.name}</p>
                                    <p className="text-[10px] text-slate-400">{formatBytes(att.size)}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onRemove(att.path);
                                    }}
                                    className="w-5 h-5 rounded-md hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-colors shrink-0"
                                    title="Quitar adjunto"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
