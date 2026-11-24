// ============================================================================
// EliteFiles | User Model
// ============================================================================
export interface User {
  userId: number;
  email: string;
  name?: string;
  mobile?: string;
  Userplan: string;    // 'FREE' | 'PRO' — matches JWT field name from backend
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface RegisterDto {
  name: string;
  email: string;
  mobile: string;
  password: string;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
    user: User;
  };
}

export interface RefreshResponse {
  success: boolean;
  data: {
    accessToken: string;
  };
}
