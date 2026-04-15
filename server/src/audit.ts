import winston from 'winston';
import * as fs from 'fs';
import * as path from 'path';

export interface AuditLog {
  timestamp: string;
  action: string;
  userId: string;
  resource: string;
  details?: any;
}

export class AuditLogger {
  private logger: winston.Logger;
  private auditLogPath: string;

  constructor(logger: winston.Logger) {
    this.logger = logger;
    this.auditLogPath = path.join(__dirname, '../logs/audit.json');
    
    // Ensure logs directory exists
    const logDir = path.dirname(this.auditLogPath);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
  }

  async log(entry: Omit<AuditLog, 'timestamp'>): Promise<void> {
    const logEntry: AuditLog = {
      timestamp: new Date().toISOString(),
      ...entry
    };
    
    // Log to Winston
    this.logger.info('Audit', logEntry);
    
    // Append to audit file
    try {
      let logs: AuditLog[] = [];
      if (fs.existsSync(this.auditLogPath)) {
        const content = fs.readFileSync(this.auditLogPath, 'utf-8');
        logs = JSON.parse(content);
      }
      logs.push(logEntry);
      
      // Keep only last 1000 entries
      if (logs.length > 1000) {
        logs = logs.slice(-1000);
      }
      
      fs.writeFileSync(this.auditLogPath, JSON.stringify(logs, null, 2));
    } catch (error) {
      this.logger.error('Failed to write audit log', error);
    }
  }

  async getRecent(limit: number = 100): Promise<AuditLog[]> {
    try {
      if (!fs.existsSync(this.auditLogPath)) {
        return [];
      }
      const content = fs.readFileSync(this.auditLogPath, 'utf-8');
      const logs: AuditLog[] = JSON.parse(content);
      return logs.slice(-limit);
    } catch (error) {
      this.logger.error('Failed to read audit log', error);
      return [];
    }
  }
}
