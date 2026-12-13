import { forwardRef, useImperativeHandle, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { cn } from '../ui/index.js';

export interface DropZoneHandle {
  /** Opens the system file picker. */
  browse: () => void;
}

export interface DropZoneProps {
  onFiles: (files: File[]) => void;
  /** Render prop: receives whether files are being dragged over the zone. */
  children: (state: { dragging: boolean; browse: () => void }) => ReactNode;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
  /** Classes added while files hover the zone. */
  draggingClassName?: string;
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

/**
 * An area that accepts dropped video files and owns the hidden file input.
 * The visible trigger is a real button rendered by the children (keyboard and
 * screen readers never depend on drag and drop).
 */
export const DropZone = forwardRef<DropZoneHandle, DropZoneProps>(function DropZone(
  { onFiles, children, multiple = true, disabled = false, className, draggingClassName },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  // dragenter/dragleave fire for every child: count them to know when the pointer really left.
  const depth = useRef(0);

  const browse = () => {
    if (!disabled) inputRef.current?.click();
  };
  useImperativeHandle(ref, () => ({ browse }));

  return (
    <div
      className={cn(className, dragging && draggingClassName)}
      onDragEnter={(e) => {
        if (disabled || !hasFiles(e)) return;
        e.preventDefault();
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (disabled || !hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (disabled || !hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        if (e.dataTransfer.files.length > 0) onFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="video/*,.mkv,.m4v,.mov,.ts,.m2ts,.mts"
        multiple={multiple}
        hidden
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
      {children({ dragging, browse })}
    </div>
  );
});
