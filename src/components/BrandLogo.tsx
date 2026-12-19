interface BrandLogoProps {
  variant?: 'mark' | 'full';
  className?: string;
  alt?: string;
}

const LOGO_SRC = '/assets/aistudio/Comanda_360_logo_8858f381.png';

export function BrandLogo({
  variant = 'mark',
  className = '',
  alt = 'Comanda 360 — Restaurant ERP & POS',
}: BrandLogoProps) {
  if (variant === 'full') {
    return (
      <div
        className={`bg-white border border-[#CBEAD4] dark:bg-white dark:border-[#432D26] rounded-2xl overflow-hidden flex items-center justify-center shadow-[0_4px_16px_-4px_rgba(15,41,30,0.10)] dark:shadow-xs select-none ${className}`}
      >
        <img
          src={LOGO_SRC}
          alt={alt}
          draggable={false}
          className="w-full h-full object-contain [transform:scale(1.55)] pointer-events-none"
        />
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden flex items-center justify-center shrink-0 select-none ${className}`}
    >
      <img
        src={LOGO_SRC}
        alt={alt}
        draggable={false}
        className="w-full h-full object-contain [transform:scale(2.35)_translateY(8.3%)] pointer-events-none"
      />
    </div>
  );
}
