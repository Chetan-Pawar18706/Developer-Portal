export interface DemoAccount {
  readonly label: string;
  readonly email: string;
  readonly password: string;
}

/** Development-only seed credentials documented in README.md. */
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { label: 'Admin', email: 'admin@devpor.com', password: 'Admin@123' },
  { label: 'PM', email: 'chetanpawar18706@gmail.com', password: 'Chetan@123' },
  { label: 'Developer', email: 'raghavshastri@gmail.com', password: 'raghav@123' },
  { label: 'Client', email: 'nikhilsury@gmail.com', password: 'nikhil@123' },
];
