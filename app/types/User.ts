export interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: 'admin' | 'user' | 'guest';
  mustChangePassword?: boolean;
  /** Bumped when the password changes or an admin expires it, so older sessions end. Missing means 0. */
  sessionVersion?: number;
  createdAt?: string;
  updatedAt?: string;
}
