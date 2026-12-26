import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import QRCode from 'qrcode';

interface LocalQrCodeProps {
  value: string;
  size?: number;
  color?: string;
  backgroundColor?: string;
}

/**
 * Renderizador de código QR 100% local usando react-native-svg y la matriz matemática de qrcode.
 * Funciona offline en iOS, Android y Web sin depender de servidores externos.
 */
export default function LocalQrCode({
  value,
  size = 220,
  color = '#0f172a',
  backgroundColor = '#ffffff',
}: LocalQrCodeProps) {
  const { pathData, moduleCount } = useMemo(() => {
    try {
      const qr = QRCode.create(value || ' ', { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const data = qr.modules.data;
      let d = '';

      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (data[r * count + c]) {
            d += `M${c},${r}h1v1h-1z`;
          }
        }
      }
      return { pathData: d, moduleCount: count };
    } catch {
      return { pathData: '', moduleCount: 21 };
    }
  }, [value]);

  const quietZone = 2;
  const viewBoxSize = moduleCount + quietZone * 2;

  return (
    <View
      style={{
        width: size,
        height: size,
        backgroundColor,
        padding: 4,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={`-${quietZone} -${quietZone} ${viewBoxSize} ${viewBoxSize}`}
      >
        <Path d={pathData} fill={color} />
      </Svg>
    </View>
  );
}
