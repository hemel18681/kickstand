/** The people the seed creates. Shared by the seed script and the hosted demo's one-click sign-in. */
export const DEMO_PASSWORD = 'kickstand-demo-1';

export const DEMO_PEOPLE = [
  { key: 'maya', name: 'Maya Chen', email: 'maya@northwind.example', admin: false, label: 'Owner of Northwind Studio' },
  { key: 'tom', name: 'Tomás Ortega', email: 'tomas@northwind.example', admin: false, label: 'Admin of Northwind Studio' },
  { key: 'priya', name: 'Priya Natarajan', email: 'priya@northwind.example', admin: false, label: 'Member of Northwind Studio' },
  { key: 'sam', name: 'Sam Okafor', email: 'sam@northwind.example', admin: false, label: 'Member of Northwind Studio' },
  { key: 'lena', name: 'Lena Fischer', email: 'lena@brightside.example', admin: false, label: 'Owner of Brightside Labs' },
  { key: 'founder', name: 'Demo Founder', email: 'founder@kickstand.dev', admin: true, label: 'Platform admin' },
] as const;

/** Who the demo page offers, in this order. */
export const DEMO_SIGN_IN = ['maya', 'tom', 'priya', 'founder'] as const;
