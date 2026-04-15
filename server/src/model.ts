import * as tf from '@tensorflow/tfjs';
import * as fs from 'fs';
import * as path from 'path';

// Set backend to CPU for Node.js compatibility
tf.setBackend('cpu');

// Traffic data point interface
interface TrafficDataPoint {
  hour: number;
  dayOfWeek: number;
  month: number;
  cars: number;
  congestion: number;
  pollution: number;
  avgSpeed: number;
  weather: number; // 0-1 scale (0=bad, 1=good)
  eventActive: number; // 0 or 1
}

interface PredictionOutput {
  congestion: number;
  pollution: number;
  recommendedAction: number; // 0=none, 1=reduce_spawn, 2=increase_spawn, 3=adjust_lights
}

export class TrafficPredictionModel {
  private model: tf.LayersModel | null = null;
  private readonly modelPath: string;
  private readonly dataPath: string;

  constructor() {
    this.modelPath = path.join(__dirname, '../models/traffic-model');
    this.dataPath = path.join(__dirname, '../data/training-data.json');
  }

  // Generate synthetic training data
  generateTrainingData(samples: number = 5000): TrafficDataPoint[] {
    const data: TrafficDataPoint[] = [];
    
    for (let i = 0; i < samples; i++) {
      const hour = Math.floor(Math.random() * 24);
      const dayOfWeek = Math.floor(Math.random() * 7);
      const month = Math.floor(Math.random() * 12);
      
      // Traffic patterns based on time
      const isRushHour = (hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19);
      const isWeekend = dayOfWeek >= 5;
      const weather = Math.random();
      const eventActive = Math.random() > 0.9 ? 1 : 0;
      
      // Base traffic calculation
      let baseCars = isWeekend ? 20 + Math.random() * 30 : 40 + Math.random() * 40;
      if (isRushHour) baseCars *= 1.5;
      if (eventActive) baseCars *= 1.3;
      if (weather < 0.3) baseCars *= 0.8;
      
      const cars = Math.min(100, Math.floor(baseCars));
      const congestion = Math.min(1, (cars / 100) * (0.8 + Math.random() * 0.4));
      const pollution = Math.min(1, (congestion * 0.7) + (cars / 100) * 0.3 + Math.random() * 0.1);
      const avgSpeed = Math.max(5, 60 - (congestion * 50) - (eventActive ? 10 : 0));
      
      data.push({
        hour: hour / 24,
        dayOfWeek: dayOfWeek / 7,
        month: month / 12,
        cars: cars / 100,
        congestion,
        pollution,
        avgSpeed: avgSpeed / 60,
        weather,
        eventActive
      });
    }
    
    return data;
  }

  // Prepare data for training
  prepareData(data: TrafficDataPoint[]): { xs: tf.Tensor2D; ys: tf.Tensor2D } {
    const features = data.map(d => [
      d.hour,
      d.dayOfWeek,
      d.month,
      d.cars,
      d.weather,
      d.eventActive
    ]);
    
    const labels = data.map(d => [
      d.congestion,
      d.pollution,
      d.congestion > 0.7 ? 1 : d.congestion < 0.3 ? 2 : 0
    ]);
    
    return {
      xs: tf.tensor2d(features),
      ys: tf.tensor2d(labels)
    };
  }

  // Build the neural network model
  buildModel(): tf.LayersModel {
    const model = tf.sequential();
    
    // Input layer
    model.add(tf.layers.dense({
      inputShape: [6],
      units: 64,
      activation: 'relu',
      kernelRegularizer: tf.regularizers.l2({ l2: 0.001 })
    }));
    
    // Hidden layers
    model.add(tf.layers.dense({
      units: 128,
      activation: 'relu',
      kernelRegularizer: tf.regularizers.l2({ l2: 0.001 })
    }));
    
    model.add(tf.layers.dropout({ rate: 0.2 }));
    
    model.add(tf.layers.dense({
      units: 64,
      activation: 'relu'
    }));
    
    model.add(tf.layers.dense({
      units: 32,
      activation: 'relu'
    }));
    
    // Output layer: congestion, pollution, action
    model.add(tf.layers.dense({
      units: 3,
      activation: 'sigmoid'
    }));
    
    model.compile({
      optimizer: tf.train.adam(0.001),
      loss: 'meanSquaredError',
      metrics: ['mae']
    });
    
    return model;
  }

  // Train the model
  async train(epochs: number = 100): Promise<void> {
    console.log('Generating training data...');
    const rawData = this.generateTrainingData(5000);
    
    // Save training data
    if (!fs.existsSync(path.dirname(this.dataPath))) {
      fs.mkdirSync(path.dirname(this.dataPath), { recursive: true });
    }
    fs.writeFileSync(this.dataPath, JSON.stringify(rawData, null, 2));
    
    console.log('Preparing data...');
    const { xs, ys } = this.prepareData(rawData);
    
    // Split data
    const splitIndex = Math.floor(xs.shape[0] * 0.8);
    const trainXs = xs.slice([0, 0], [splitIndex, 6]);
    const trainYs = ys.slice([0, 0], [splitIndex, 3]);
    const valXs = xs.slice([splitIndex, 0], [xs.shape[0] - splitIndex, 6]);
    const valYs = ys.slice([splitIndex, 0], [ys.shape[0] - splitIndex, 3]);
    
    console.log('Building model...');
    this.model = this.buildModel();
    
    console.log('Training model...');
    const history = await this.model.fit(trainXs, trainYs, {
      epochs,
      batchSize: 32,
      validationData: [valXs, valYs],
      verbose: 1
    });
    
    // Save model weights and architecture manually for Node.js compatibility
    if (!fs.existsSync(this.modelPath)) {
      fs.mkdirSync(this.modelPath, { recursive: true });
    }
    
    // Save model architecture
    const architecture = this.model.toJSON();
    fs.writeFileSync(
      path.join(this.modelPath, 'model.json'),
      JSON.stringify(architecture, null, 2)
    );
    
    // Save weights
    const weights = this.model.getWeights().map(w => ({
      shape: w.shape,
      data: Array.from(w.dataSync())
    }));
    fs.writeFileSync(
      path.join(this.modelPath, 'weights.json'),
      JSON.stringify(weights)
    );
    
    console.log('Model saved to', this.modelPath);
    
    // Cleanup tensors
    xs.dispose();
    ys.dispose();
    trainXs.dispose();
    trainYs.dispose();
    valXs.dispose();
    valYs.dispose();
  }

  // Load existing model
  async load(): Promise<boolean> {
    try {
      const modelFile = path.join(this.modelPath, 'model.json');
      const weightsFile = path.join(this.modelPath, 'weights.json');
      
      if (fs.existsSync(modelFile) && fs.existsSync(weightsFile)) {
        // Rebuild model from architecture
        this.model = this.buildModel();
        
        // Load weights
        const weightsData = JSON.parse(fs.readFileSync(weightsFile, 'utf-8'));
        const weights = weightsData.map((w: any) => 
          tf.tensor(w.data, w.shape)
        );
        this.model.setWeights(weights);
        
        console.log('Model loaded from', this.modelPath);
        return true;
      }
    } catch (error) {
      console.error('Error loading model:', error);
    }
    return false;
  }

  // Make prediction
  predict(input: TrafficDataPoint): PredictionOutput {
    if (!this.model) {
      throw new Error('Model not loaded or trained');
    }
    
    const inputTensor = tf.tensor2d([[
      input.hour,
      input.dayOfWeek,
      input.month,
      input.cars,
      input.weather,
      input.eventActive
    ]]);
    
    const prediction = this.model.predict(inputTensor) as tf.Tensor;
    const values = prediction.dataSync();
    
    inputTensor.dispose();
    prediction.dispose();
    
    return {
      congestion: values[0],
      pollution: values[1],
      recommendedAction: Math.round(values[2] * 3)
    };
  }

  // Get model info
  getInfo(): { loaded: boolean; path: string } {
    return {
      loaded: this.model !== null,
      path: this.modelPath
    };
  }
}

export default TrafficPredictionModel;
