import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class AuthService {
  constructor(private readonly jwt: JwtService) {}

  async validatePassword(password: string): Promise<boolean> {
    const storedPassword = process.env.DASHBOARD_PASSWORD || 'admin123';
    // Support both plain and bcrypt-hashed passwords
    if (storedPassword.startsWith('$2')) {
      return bcrypt.compare(password, storedPassword);
    }
    return password === storedPassword;
  }

  signToken(): string {
    return this.jwt.sign({ sub: 'admin', role: 'admin' });
  }

  verifyToken(token: string): { sub: string; role: string } | null {
    try {
      return this.jwt.verify(token);
    } catch {
      return null;
    }
  }
}
