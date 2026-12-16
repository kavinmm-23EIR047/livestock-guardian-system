import Home from '@/components/home/home';

export const metadata = {
  title: { absolute: 'Livestock Guardian: cattle health, GPS and farm records' },
  description: 'Sensor collars, fever and boundary alerts, and complete dairy farm records. Each farm keeps its data in its own Firebase project.',
};

export default function Page() {
  return <Home />;
}
