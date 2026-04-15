import TrafficPredictionModel from './model';

async function train() {
  const model = new TrafficPredictionModel();
  console.log('Starting model training...');
  await model.train(100);
  console.log('Training complete!');
}

train().catch(console.error);
