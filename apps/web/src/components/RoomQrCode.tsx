import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface RoomQrCodeProps {
  url: string;
  code: string;
}

export const RoomQrCode: React.FC<RoomQrCodeProps> = ({ url, code }) => {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toString(url, {
      type: 'svg',
      margin: 1,
      width: 144,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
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
  }, [url]);

  if (!svgMarkup) return null;

  return (
    <div
      className="inline-flex flex-col items-center rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs dark:border-slate-700"
      aria-label={`QR Code de convite para a sala ${code}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
};
