import { useEffect, useState } from 'react';
import { MenuItem } from '../types/restaurant';

interface DishMediaProps {
  item: MenuItem;
  className?: string;
}

function EditorialIllustration({ item }: { item: MenuItem }) {
  const key =
    item.ilustracionKey ??
    (item.categoria === 'entradas'
      ? 'empanadas'
      : item.categoria === 'postres'
        ? 'tres_leches'
        : item.categoria === 'platos_fuertes'
          ? 'plato_fuerte'
          : 'chicha');

  if (key === 'plato_fuerte') {
    return (
      <div className="w-full h-full bg-[#ECF9F0] dark:bg-[#2E1F1B] flex items-center justify-center relative overflow-hidden">
        <svg viewBox="0 0 240 180" className="w-4/5 h-4/5" aria-hidden="true">
          <ellipse cx="120" cy="142" rx="84" ry="16" fill="#E3D9C8" />
          <circle cx="120" cy="96" r="58" fill="#FAF7F2" stroke="#D6CCB8" strokeWidth="2" />
          <circle cx="120" cy="96" r="42" fill="#F6F2EA" stroke="#E7DFD1" strokeWidth="1.5" />
          <ellipse cx="116" cy="98" rx="28" ry="18" fill="#B45309" />
          <path d="M98 92 Q116 84 134 94" stroke="#FDE68A" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="144" cy="84" r="9" fill="#16A34A" opacity="0.82" />
          <circle cx="94" cy="110" r="8" fill="#EAB308" opacity="0.9" />
        </svg>
      </div>
    );
  }

  if (key === 'empanadas') {
    return (
      <div className="w-full h-full bg-[#ECF9F0] dark:bg-[#2E1F1B] flex items-center justify-center relative overflow-hidden">
        <svg viewBox="0 0 240 180" className="w-4/5 h-4/5" aria-hidden="true">
          <ellipse cx="120" cy="142" rx="82" ry="16" fill="#E4DACB" />
          <circle cx="120" cy="96" r="56" fill="#FAF7F2" stroke="#D6CCB8" strokeWidth="2" />
          <path d="M78 102 C82 72, 128 64, 146 92 Z" fill="#D97706" />
          <path d="M78 102 C95 112, 130 110, 146 92" fill="none" stroke="#92400E" strokeWidth="2.5" strokeDasharray="4 4" />
          <path d="M96 118 C104 88, 150 84, 164 112 Z" fill="#F59E0B" />
          <path d="M96 118 C115 126, 148 124, 164 112" fill="none" stroke="#B45309" strokeWidth="2.5" strokeDasharray="4 4" />
          <circle cx="158" cy="72" r="14" fill="#DC2626" opacity="0.88" />
          <circle cx="158" cy="72" r="9" fill="#EF4444" />
        </svg>
      </div>
    );
  }

  if (key === 'tostones') {
    return (
      <div className="w-full h-full bg-[#ECF9F0] dark:bg-[#2E1F1B] flex items-center justify-center relative overflow-hidden">
        <svg viewBox="0 0 240 180" className="w-4/5 h-4/5" aria-hidden="true">
          <ellipse cx="120" cy="140" rx="80" ry="15" fill="#E2D9C8" />
          <ellipse cx="120" cy="96" rx="64" ry="44" fill="#FAF7F2" stroke="#D6CCB8" strokeWidth="2" />
          <ellipse cx="96" cy="92" rx="22" ry="16" fill="#EAB308" />
          <ellipse cx="138" cy="88" rx="22" ry="16" fill="#CA8A04" />
          <ellipse cx="116" cy="110" rx="24" ry="16" fill="#FACC15" />
          <path d="M84 86 Q96 78 108 86" stroke="#FFFFFF" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M126 82 Q138 74 150 82" stroke="#FFFFFF" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M104 104 Q116 96 128 104" stroke="#FFFFFF" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="145" cy="110" r="8" fill="#16A34A" opacity="0.75" />
        </svg>
      </div>
    );
  }

  if (key === 'golfeado') {
    return (
      <div className="w-full h-full bg-[#ECF9F0] dark:bg-[#2E1F1B] flex items-center justify-center relative overflow-hidden">
        <svg viewBox="0 0 240 180" className="w-4/5 h-4/5" aria-hidden="true">
          <ellipse cx="120" cy="138" rx="76" ry="14" fill="#E2D6C5" />
          <circle cx="120" cy="94" r="54" fill="#FAF7F2" stroke="#D6CCB8" strokeWidth="2" />
          <circle cx="120" cy="94" r="34" fill="#B45309" />
          <path
            d="M120 94 m-26 0 a26 26 0 1 0 52 0 a20 20 0 1 0 -40 0 a12 12 0 1 0 24 0"
            fill="none"
            stroke="#FDE68A"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <rect x="86" y="74" width="68" height="22" rx="6" fill="#FFFBEB" opacity="0.92" transform="rotate(-8 120 85)" />
        </svg>
      </div>
    );
  }

  if (key === 'tres_leches') {
    return (
      <div className="w-full h-full bg-[#ECF9F0] dark:bg-[#2E1F1B] flex items-center justify-center relative overflow-hidden">
        <svg viewBox="0 0 240 180" className="w-4/5 h-4/5" aria-hidden="true">
          <ellipse cx="120" cy="142" rx="78" ry="14" fill="#E5DDD0" />
          <path d="M74 114 L166 114 L156 132 L84 132 Z" fill="#FDE68A" />
          <rect x="74" y="84" width="92" height="30" rx="4" fill="#F3E8D2" />
          <path d="M72 84 Q88 68 104 82 Q120 62 136 82 Q152 68 168 84 Z" fill="#FFFFFF" stroke="#E7E0D4" strokeWidth="1.5" />
          <circle cx="120" cy="68" r="6" fill="#B91C1C" />
        </svg>
      </div>
    );
  }

  if (key === 'cocada') {
    return (
      <div className="w-full h-full bg-[#ECF9F0] dark:bg-[#2E1F1B] flex items-center justify-center relative overflow-hidden">
        <svg viewBox="0 0 240 180" className="w-4/5 h-4/5" aria-hidden="true">
          <ellipse cx="120" cy="148" rx="48" ry="10" fill="#DCE3DC" />
          <path d="M90 66 L150 66 L140 142 L100 142 Z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <path d="M94 84 L146 84 L138 138 L102 138 Z" fill="#FAF8F5" />
          <path d="M92 78 Q120 56 148 78" fill="#F5F5F4" />
          <line x1="134" y1="42" x2="122" y2="96" stroke="#15803D" strokeWidth="4" strokeLinecap="round" />
          <circle cx="114" cy="70" r="2" fill="#92400E" />
          <circle cx="124" cy="68" r="2" fill="#92400E" />
          <circle cx="120" cy="74" r="2" fill="#92400E" />
        </svg>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-[#ECF9F0] dark:bg-[#2E1F1B] flex items-center justify-center relative overflow-hidden">
      <svg viewBox="0 0 240 180" className="w-4/5 h-4/5" aria-hidden="true">
        <ellipse cx="120" cy="148" rx="46" ry="10" fill="#E2D9CB" />
        <path d="M92 64 L148 64 L140 142 L100 142 Z" fill="#FFFFFF" stroke="#D6CCB8" strokeWidth="2" />
        <path d="M96 80 L144 80 L138 138 L102 138 Z" fill="#FEF3C7" />
        <line x1="132" y1="42" x2="122" y2="94" stroke="#B45309" strokeWidth="4" strokeLinecap="round" />
        <path d="M104 80 Q120 72 136 80" stroke="#92400E" strokeWidth="2" fill="none" />
      </svg>
    </div>
  );
}

export function DishMedia({ item, className = '' }: DishMediaProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [item.imagenUrl]);

  if (item.imagenUrl && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-[#ECF9F0] dark:bg-[#2E1F1B] ${className}`}>
        <img
          key={item.imagenUrl}
          src={item.imagenUrl}
          alt={item.nombre}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <EditorialIllustration item={item} />
    </div>
  );
}
