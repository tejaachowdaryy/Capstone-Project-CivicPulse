import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';

interface Props {
  src: string;
  alt: string;
  caption?: string;
  className?: string;
}

export const EvidenceImage: React.FC<Props> = ({ src, alt, caption, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 border border-slate-200 rounded-md p-6 text-slate-500 ${className}`}
      >
        <ImageOff className="w-5 h-5 mb-2 text-slate-400" aria-hidden="true" />
        <p className="text-xs font-medium text-slate-600 text-center">{caption || alt}</p>
      </div>
    );
  }

  return (
    <figure className="space-y-2">
      <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-100 aspect-[4/3]">
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover ${className}`}
        />
      </div>
      {caption && <figcaption className="text-xs text-slate-500">{caption}</figcaption>}
    </figure>
  );
};
