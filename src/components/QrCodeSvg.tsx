import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
}

export function QrCodeSvg({ value, size = 180, className = '' }: QrCodeSvgProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toString(value, {
      type: 'svg',
      margin: 1,
      width: size,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#1C1917',
        light: '#FFFFFF',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (!svgMarkup) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`bg-white border border-[#E4E0D8] flex items-center justify-center text-xs text-[#78716C] ${className}`}
      >
        Generando QR…
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`bg-white [&>svg]:w-full [&>svg]:h-full ${className}`}
      aria-label={`Código QR para ${value}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
