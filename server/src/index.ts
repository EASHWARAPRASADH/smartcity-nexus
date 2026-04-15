import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import winston from 'winston';
import TrafficPredictionModel from './model';
import { AuditLogger } from './audit';
import { authMiddleware, roleMiddleware, generateToken } from './auth';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

// Logger setup
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/combined.log' })
  ]
});

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// Initialize model and audit logger
const model = new TrafficPredictionModel();
const auditLogger = new AuditLogger(logger);

// Track telemetry data for training
const telemetryStore: any[] = [];
const MAX_TELEMETRY_STORE = 1000;

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth routes
app.post('/auth/login', async (req, res) => {
  const { email, role } = req.body;
  
  if (!email || !role) {
    return res.status(400).json({ error: 'Email and role required' });
  }
  
  const token = generateToken({ email, role, id: `user-${Date.now()}` }, JWT_SECRET);
  
  await auditLogger.log({
    action: 'login',
    userId: email,
    resource: 'auth',
    details: { role }
  });
  
  res.json({ token, user: { email, role } });
});

// Model management routes (Admin only)
app.post('/api/model/train', authMiddleware, roleMiddleware(['admin']), async (req, res) => {
  try {
    await auditLogger.log({
      action: 'train_model',
      userId: (req as any).user.email,
      resource: 'model'
    });
    
    await model.train(100);
    
    res.json({ 
      success: true, 
      message: 'Model trained successfully',
      info: model.getInfo()
    });
  } catch (error) {
    logger.error('Training error:', error);
    res.status(500).json({ error: 'Training failed' });
  }
});

app.get('/api/model/info', authMiddleware, (req, res) => {
  res.json(model.getInfo());
});

interface PredictionInput {
  hour?: number;
  dayOfWeek?: number;
  month?: number;
  cars?: number;
  weather?: number;
  eventActive?: number;
}

// Prediction endpoint
app.post('/api/predict', authMiddleware, (req, res) => {
  try {
    const { hour, dayOfWeek, month, cars, weather, eventActive } = req.body as PredictionInput;
    
    if (!model.getInfo().loaded) {
      return res.status(503).json({ error: 'Model not trained yet' });
    }
    
    const prediction = model.predict({
      hour: hour !== undefined ? hour : new Date().getHours() / 24,
      dayOfWeek: dayOfWeek !== undefined ? dayOfWeek : new Date().getDay() / 7,
      month: month !== undefined ? month : new Date().getMonth() / 12,
      cars: cars || 0,
      weather: weather !== undefined ? weather : 0.8,
      eventActive: eventActive || 0,
      // These are computed by the model
      congestion: 0,
      pollution: 0,
      avgSpeed: 0
    });
    
    // Map action number to string
    const actions = ['none', 'reduce_spawn', 'increase_spawn', 'adjust_lights'];
    
    const actionMessages: Record<string, string> = {
      'none': 'Traffic flow is optimal. No adjustments needed.',
      'reduce_spawn': 'High congestion predicted. Recommend reducing incoming traffic.',
      'increase_spawn': 'Low traffic detected. Can accommodate more vehicles.',
      'adjust_lights': 'Consider adjusting traffic light timing for better flow.'
    };
    
    const action = actions[prediction.recommendedAction] || 'none';
    
    auditLogger.log({
      action: 'predict',
      userId: (req as any).user.email,
      resource: 'prediction',
      details: { input: req.body, output: prediction }
    });
    
    res.json({
      prediction: {
        congestion: prediction.congestion,
        pollution: prediction.pollution,
        action,
        message: actionMessages[action]
      }
    });
  } catch (error) {
    logger.error('Prediction error:', error);
    res.status(500).json({ error: 'Prediction failed' });
  }
});

// Telemetry endpoints
app.post('/api/telemetry', authMiddleware, (req, res) => {
  const telemetry = {
    ...req.body,
    timestamp: new Date().toISOString(),
    userId: (req as any).user.email
  };
  
  telemetryStore.push(telemetry);
  if (telemetryStore.length > MAX_TELEMETRY_STORE) {
    telemetryStore.shift();
  }
  
  auditLogger.log({
    action: 'telemetry_submit',
    userId: (req as any).user.email,
    resource: 'telemetry'
  });
  
  res.json({ success: true });
});

app.get('/api/telemetry', authMiddleware, (req, res) => {
  const limit = parseInt(req.query.limit as string) || 100;
  const data = telemetryStore.slice(-limit);
  
  auditLogger.log({
    action: 'telemetry_read',
    userId: (req as any).user.email,
    resource: 'telemetry'
  });
  
  res.json({ data, count: data.length });
});

// Analytics report endpoint
app.get('/api/analytics/daily', authMiddleware, async (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  const todayData = telemetryStore.filter(t => t.timestamp?.startsWith(today));
  
  const avgCongestion = todayData.reduce((sum, t) => sum + (t.congestion || 0), 0) / (todayData.length || 1);
  const avgPollution = todayData.reduce((sum, t) => sum + (t.pollution || 0), 0) / (todayData.length || 1);
  const maxCars = Math.max(...todayData.map(t => t.cars || 0), 0);
  
  const report = {
    date: today,
    summary: {
      totalReadings: todayData.length,
      avgCongestion,
      avgPollution,
      maxCars
    },
    recommendations: avgCongestion > 0.7 
      ? 'High congestion detected. Consider traffic light optimization.'
      : avgPollution > 0.6 
      ? 'Elevated pollution levels. Consider emission controls.'
      : 'Traffic conditions within normal parameters.'
  };
  
  await auditLogger.log({
    action: 'generate_report',
    userId: (req as any).user.email,
    resource: 'analytics',
    details: { report }
  });
  
  res.json(report);
});

// Audit log endpoint (Admin only)
app.get('/api/audit', authMiddleware, roleMiddleware(['admin']), async (req, res) => {
  const logs = await auditLogger.getRecent(100);
  res.json({ logs });
});

// Initialize and start
async function start() {
  // Create logs directory
  const fs = await import('fs');
  if (!fs.existsSync('logs')) {
    fs.mkdirSync('logs');
  }
  
  // Try to load existing model or auto-train
  const loaded = await model.load();
  if (!loaded) {
    logger.info('No existing model found. Run POST /api/model/train to train.');
  }
  
  app.listen(PORT, () => {
    logger.info(`Smart City API running on port ${PORT}`);
    console.log(`Server ready at http://localhost:${PORT}`);
    console.log('API endpoints:');
    console.log('  POST /auth/login - Get JWT token');
    console.log('  POST /api/model/train - Train ML model (admin)');
    console.log('  POST /api/predict - Get traffic prediction');
    console.log('  POST /api/telemetry - Submit telemetry data');
    console.log('  GET  /api/telemetry - Get recent telemetry');
    console.log('  GET  /api/analytics/daily - Daily report');
    console.log('  GET  /api/audit - Access logs (admin)');
  });
}

start().catch(console.error);
