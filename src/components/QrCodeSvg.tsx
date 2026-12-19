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
        dark: '#0F291E',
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
        className={`bg-white border border-[#CBEAD4] rounded-xl flex items-center justify-center text-xs font-medium text-[#3F6250] dark:bg-[#221714] dark:border-[#432D26] dark:text-[#D8C3B0] ${className}`}
      >
        Generando QR…
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`bg-white [&>svg]:w-full [&>svg]:h-full dark:bg-[#221714] ${className}`}
      aria-label={`Código QR para ${value}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
