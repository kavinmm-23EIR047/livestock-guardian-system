import HardwareGuide from '@/components/hardware-guide';

export const metadata = {
  title: 'Hardware connection guide',
  description: 'Parts, wiring, setup and fault finding for the ESP32 LoRa cattle collar and farm gateway, with a PDF to download.',
};

export default function Page() {
  return <HardwareGuide />;
}
