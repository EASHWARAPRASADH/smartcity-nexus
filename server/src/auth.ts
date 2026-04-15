import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';

export interface UserPayload {
  id: string;
  email: string;
  role: 'guest' | 'operator' | 'admin';
}

export function generateToken(user: UserPayload, secret: string): string {
  return jwt.sign(user, secret, { expiresIn: '24h' });
}

export function verifyToken(token: string, secret: string): UserPayload | null {
  try {
    return jwt.verify(token, secret) as UserPayload;
  } catch {
    return null;
  }
}

export const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }
  
  const token = authHeader.split(' ')[1];
  const secret = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
  const user = verifyToken(token, secret);
  
  if (!user) {
    return res.status(401).json({ error: 'Invalid token' });
  }
  
  (req as any).user = user;
  next();
};

export const roleMiddleware = (allowedRoles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user as UserPayload;
    
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    
    next();
  };
};
