import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';

interface DropZoneProps {
  accept?: string;
  multiple?: boolean;
  label: string;
  sublabel?: string;
  compact?: boolean;
  onFiles: (files: File[]) => void;
}

export const DropZone: React.FC<DropZoneProps> = ({
  accept,
  multiple = false,
  label,
  sublabel,
  compact = false,
  onFiles,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    onFiles(Array.from(list));
  };

  return (
    <div
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`cursor-pointer rounded-lg border border-dashed transition-colors select-none flex items-center justify-center text-center ${
        compact ? 'px-4 py-3 flex-row gap-3 text-left' : 'px-6 py-10 flex-col gap-2'
      }`}
      style={{
        borderColor: dragging ? 'var(--dp-accent)' : 'var(--dp-border-strong)',
        background: dragging ? 'var(--dp-accent-soft)' : 'var(--dp-surface)',
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <div
        className="w-8 h-8 rounded-md border flex items-center justify-center shrink-0"
        style={{
          background: dragging ? 'var(--dp-accent)' : 'var(--dp-surface-2)',
          borderColor: dragging ? 'var(--dp-accent)' : 'var(--dp-border)',
          color: dragging ? '#fff' : 'var(--dp-ink-soft)',
        }}
      >
        <Upload size={14} />
      </div>
      <div className={compact ? 'min-w-0 flex-1' : ''}>
        <div className="text-[12.5px] font-medium" style={{ color: 'var(--dp-ink)' }}>
          {label}
        </div>
        {sublabel && (
          <div className="text-[11.5px] mt-0.5" style={{ color: 'var(--dp-muted)' }}>
            {sublabel}
          </div>
        )}
      </div>
      {compact && (
        <span
          className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-md text-[11.5px] font-medium border shrink-0"
          style={{ borderColor: 'var(--dp-border-strong)', color: 'var(--dp-ink)', background: 'var(--dp-surface)' }}
        >
          Choose file
        </span>
      )}
    </div>
  );
};
