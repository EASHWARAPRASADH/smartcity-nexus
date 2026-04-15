export type ZoneType = 'residential' | 'commercial' | 'industrial' | 'park' | 'hospital' | 'downtown';

export type EventType = 'parade' | 'construction' | 'emergency' | 'accident' | 'festival';

export interface CityEvent {
  id: string;
  type: EventType;
  x: number;
  y: number;
  startTime: number;
  duration: number; // in milliseconds
  severity: 'low' | 'medium' | 'high';
  description: string;
  affectedRoads: string[]; // road IDs affected by this event
}

export interface Zone {
  x: number;
  y: number;
  type: ZoneType;
}

export interface Intersection {
  id: string;
  x: number;
  y: number;
  // 0: NS Green, EW Red
  // 1: NS Yellow, EW Red
  // 2: NS Red, EW Green
  // 3: NS Red, EW Yellow
  lightState: number;
  lightTimer: number;
  interval?: number;
}

export interface Road {
  id: string;
  from: string;
  to: string;
  congestion: number; // 0 to 1
  pollution: number; // 0 to 1
}

export interface Car {
  id: string;
  x: number;
  y: number;
  path: string[]; // Array of intersection IDs
  currentPathIndex: number;
  speed: number;
  maxSpeed: number;
  color: string;
  status: 'moving' | 'waiting_light' | 'waiting_traffic';
  distanceToNext: number; // Distance to next intersection
  laneOffset: number;
  targetLaneOffset: number;
  repathCooldown: number;
}

export class CitySimulation {
  gridWidth: number;
  gridHeight: number;
  intersections: Map<string, Intersection> = new Map();
  roads: Map<string, Road> = new Map();
  zones: Zone[] = [];
  cars: Car[] = [];
  events: CityEvent[] = [];
  
  timeMultiplier: number = 1;
  lastTick: number = 0;
  spawnRate: number = 0.02; // Initial spawn rate
  
  // Stats
  totalCars: number = 0;
  averageCongestion: number = 0;
  averagePollution: number = 0;

  // Event tracking
  private lastEventTime: number = 0;
  private eventCooldown: number = 15000; // Min time between events (15s)

  constructor(width: number, height: number) {
    this.gridWidth = width;
    this.gridHeight = height;
    this.initCity();
  }

  initCity() {
    // Create intersections
    for (let x = 0; x < this.gridWidth; x++) {
      for (let y = 0; y < this.gridHeight; y++) {
        const id = `${x},${y}`;
        this.intersections.set(id, {
          id,
          x,
          y,
          lightState: Math.floor(Math.random() * 4),
          lightTimer: Math.random() * 5000,
        });
      }
    }

    // Create roads (two-way)
    for (let x = 0; x < this.gridWidth; x++) {
      for (let y = 0; y < this.gridHeight; y++) {
        if (x < this.gridWidth - 1) {
          this.addRoad(`${x},${y}`, `${x + 1},${y}`);
          this.addRoad(`${x + 1},${y}`, `${x},${y}`);
        }
        if (y < this.gridHeight - 1) {
          this.addRoad(`${x},${y}`, `${x},${y + 1}`);
          this.addRoad(`${x},${y + 1}`, `${x},${y}`);
        }
      }
    }

    // Create zones
    const zoneTypes: ZoneType[] = ['residential', 'commercial', 'industrial', 'park', 'hospital', 'downtown'];
    for (let x = 0; x < this.gridWidth - 1; x++) {
      for (let y = 0; y < this.gridHeight - 1; y++) {
        // Assign zones somewhat logically
        let type: ZoneType = 'residential';
        if (x > 1 && x < 4 && y > 1 && y < 4) type = 'downtown';
        else if (x === 0 && y === 0) type = 'hospital';
        else if (x === this.gridWidth - 2 && y === 0) type = 'industrial';
        else if (y === this.gridHeight - 2 && x > 2) type = 'park';
        else if (Math.random() > 0.7) type = 'commercial';
        
        this.zones.push({ x, y, type });
      }
    }
  }

  addRoad(from: string, to: string) {
    const id = `${from}->${to}`;
    this.roads.set(id, { id, from, to, congestion: 0, pollution: 0 });
  }

  spawnCar() {
    const startNodes = Array.from(this.intersections.values()).filter(
      n => n.x === 0 || n.x === this.gridWidth - 1 || n.y === 0 || n.y === this.gridHeight - 1
    );
    if (startNodes.length === 0) return;
    
    const start = startNodes[Math.floor(Math.random() * startNodes.length)];
    let end = startNodes[Math.floor(Math.random() * startNodes.length)];
    while (end === start) {
      end = startNodes[Math.floor(Math.random() * startNodes.length)];
    }

    const path = this.findPath(start.id, end.id);
    if (!path || path.length < 2) return;

    const colors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#ffffff', '#94a3b8'];

    this.cars.push({
      id: Math.random().toString(36).substr(2, 9),
      x: start.x,
      y: start.y,
      path,
      currentPathIndex: 0,
      speed: 0,
      maxSpeed: 0.015 + Math.random() * 0.015, // Grid units per tick (approx)
      color: colors[Math.floor(Math.random() * colors.length)],
      status: 'moving',
      distanceToNext: 1,
      laneOffset: 0,
      targetLaneOffset: 0,
      repathCooldown: 0,
    });
  }

  // Dijkstra for pathfinding considering congestion
  findPath(startId: string, endId: string): string[] | null {
    const queue: { id: string; path: string[]; cost: number }[] = [{ id: startId, path: [startId], cost: 0 }];
    const visited = new Map<string, number>();
    visited.set(startId, 0);

    while (queue.length > 0) {
      // Sort to get lowest cost (simple priority queue)
      queue.sort((a, b) => a.cost - b.cost);
      const current = queue.shift()!;

      if (current.id === endId) return current.path;

      const currentInt = this.intersections.get(current.id)!;
      const neighbors = [
        `${currentInt.x + 1},${currentInt.y}`,
        `${currentInt.x - 1},${currentInt.y}`,
        `${currentInt.x},${currentInt.y + 1}`,
        `${currentInt.x},${currentInt.y - 1}`,
      ].filter(id => this.intersections.has(id));

      for (const neighbor of neighbors) {
        const roadId = `${current.id}->${neighbor}`;
        const road = this.roads.get(roadId);
        // Base cost is 1, add congestion penalty
        const cost = current.cost + 1 + (road ? road.congestion * 5 : 0);

        if (!visited.has(neighbor) || cost < visited.get(neighbor)!) {
          visited.set(neighbor, cost);
          queue.push({ id: neighbor, path: [...current.path, neighbor], cost });
        }
      }
    }
    return null;
  }

  tick(deltaMs: number) {
    const dt = deltaMs * this.timeMultiplier;
    
    this.updateTrafficLights(dt);
    this.updateCars(dt);
    this.updateSensors(dt);
    this.updateEvents(dt, performance.now());
    
    // Auto-spawn cars based on spawnRate
    if (Math.random() < this.spawnRate * this.timeMultiplier) {
      this.spawnCar();
    }
  }

  updateEvents(dt: number, currentTime: number) {
    // Remove expired events
    this.events = this.events.filter(event => {
      const isExpired = currentTime - event.startTime > event.duration;
      if (isExpired) {
        // Clear event effects from roads
        event.affectedRoads.forEach(roadId => {
          const road = this.roads.get(roadId);
          if (road) {
            road.congestion = Math.max(0, road.congestion - 0.3);
          }
        });
      }
      return !isExpired;
    });

    // Randomly spawn new events
    if (currentTime - this.lastEventTime > this.eventCooldown && Math.random() < 0.003 * this.timeMultiplier) {
      this.spawnRandomEvent(currentTime);
      this.lastEventTime = currentTime;
    }

    // Apply event effects to roads
    this.events.forEach(event => {
      event.affectedRoads.forEach(roadId => {
        const road = this.roads.get(roadId);
        if (road) {
          let congestionBoost = 0;
          switch (event.severity) {
            case 'low': congestionBoost = 0.01; break;
            case 'medium': congestionBoost = 0.03; break;
            case 'high': congestionBoost = 0.06; break;
          }
          road.congestion = Math.min(1, road.congestion + congestionBoost);
        }
      });
    });
  }

  spawnRandomEvent(currentTime: number) {
    const eventTypes: EventType[] = ['parade', 'construction', 'emergency', 'accident', 'festival'];
    const type = eventTypes[Math.floor(Math.random() * eventTypes.length)];
    
    // Pick random location within grid
    const x = Math.floor(Math.random() * (this.gridWidth - 1));
    const y = Math.floor(Math.random() * (this.gridHeight - 1));
    
    // Find affected roads (roads connected to this location)
    const affectedRoads: string[] = [];
    const centerId = `${x},${y}`;
    const neighbors = [
      `${x + 1},${y}`,
      `${x - 1},${y}`,
      `${x},${y + 1}`,
      `${x},${y - 1}`,
    ];
    
    neighbors.forEach(neighborId => {
      if (this.intersections.has(neighborId)) {
        affectedRoads.push(`${centerId}->${neighborId}`);
        affectedRoads.push(`${neighborId}->${centerId}`);
      }
    });

    // Expand affected area for larger events
    if (type === 'parade' || type === 'festival') {
      // Affect a 2x2 or 3x3 area
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < this.gridWidth && ny >= 0 && ny < this.gridHeight) {
            const nid = `${nx},${ny}`;
            const nNeighbors = [
              `${nx + 1},${ny}`, `${nx - 1},${ny}`,
              `${nx},${ny + 1}`, `${nx},${ny - 1}`,
            ];
            nNeighbors.forEach(nnId => {
              if (this.intersections.has(nnId)) {
                affectedRoads.push(`${nid}->${nnId}`);
              }
            });
          }
        }
      }
    }

    let severity: 'low' | 'medium' | 'high' = 'low';
    let duration = 10000; // 10 seconds base
    let description = '';

    switch (type) {
      case 'emergency':
        severity = Math.random() > 0.5 ? 'high' : 'medium';
        duration = 8000 + Math.random() * 7000; // 8-15 seconds
        description = severity === 'high' ? 'Ambulance responding to emergency' : 'Medical transport in progress';
        break;
      case 'accident':
        severity = Math.random() > 0.6 ? 'high' : 'medium';
        duration = 15000 + Math.random() * 15000; // 15-30 seconds
        description = severity === 'high' ? 'Major traffic accident - road blocked' : 'Minor collision - slowing traffic';
        break;
      case 'construction':
        severity = 'medium';
        duration = 20000 + Math.random() * 20000; // 20-40 seconds
        description = 'Road construction - lane restrictions';
        break;
      case 'parade':
        severity = 'high';
        duration = 25000 + Math.random() * 15000; // 25-40 seconds
        description = 'City parade in progress - street closures';
        break;
      case 'festival':
        severity = 'medium';
        duration = 30000 + Math.random() * 20000; // 30-50 seconds
        description = 'Street festival - increased pedestrian activity';
        break;
    }

    const event: CityEvent = {
      id: Math.random().toString(36).substr(2, 9),
      type,
      x,
      y,
      startTime: currentTime,
      duration,
      severity,
      description,
      affectedRoads: [...new Set(affectedRoads)], // deduplicate
    };

    this.events.push(event);
  }

  // Manual event trigger for testing or user control
  triggerEvent(type: EventType, x?: number, y?: number) {
    const currentTime = performance.now();
    const targetX = x ?? Math.floor(Math.random() * (this.gridWidth - 1));
    const targetY = y ?? Math.floor(Math.random() * (this.gridHeight - 1));
    
    // Temporarily set lastEventTime to allow immediate spawn
    const originalCooldown = this.lastEventTime;
    this.lastEventTime = 0;
    
    // Force spawn specific event type by manipulating the spawn
    const eventTypes: EventType[] = ['parade', 'construction', 'emergency', 'accident', 'festival'];
    const targetIndex = eventTypes.indexOf(type);
    
    // Spawn the event manually
    this.spawnRandomEvent(currentTime);
    
    // Modify the last spawned event to be our target type
    const lastEvent = this.events[this.events.length - 1];
    if (lastEvent) {
      lastEvent.type = type;
      // Update description based on type
      switch (type) {
        case 'emergency':
          lastEvent.description = 'Ambulance responding to emergency';
          lastEvent.severity = 'high';
          break;
        case 'accident':
          lastEvent.description = 'Traffic accident - use caution';
          lastEvent.severity = 'medium';
          break;
        case 'construction':
          lastEvent.description = 'Road work ahead';
          lastEvent.severity = 'medium';
          break;
        case 'parade':
          lastEvent.description = 'Parade in progress';
          lastEvent.severity = 'high';
          break;
        case 'festival':
          lastEvent.description = 'Street festival';
          lastEvent.severity = 'medium';
          break;
      }
    }
    
    this.lastEventTime = originalCooldown;
  }

  updateTrafficLights(dt: number) {
    for (const intersection of this.intersections.values()) {
      intersection.lightTimer -= dt;
      if (intersection.lightTimer <= 0) {
        intersection.lightState = (intersection.lightState + 1) % 4;
        // Default: Green: 4000ms, Yellow: 1000ms. Can be overridden by intersection.interval
        const greenTime = intersection.interval || 4000;
        intersection.lightTimer = (intersection.lightState % 2 === 0) ? greenTime : 1000;
      }
    }
  }

  updateCars(dt: number) {
    // Reset road congestion
    for (const road of this.roads.values()) {
      road.congestion *= 0.95; // Decay
    }

    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      
      if (car.currentPathIndex >= car.path.length - 1) {
        this.cars.splice(i, 1);
        continue;
      }

      car.repathCooldown -= dt;

      const currentIntId = car.path[car.currentPathIndex];
      const nextIntId = car.path[car.currentPathIndex + 1];
      const currentInt = this.intersections.get(currentIntId)!;
      const nextInt = this.intersections.get(nextIntId)!;

      // Dynamic Repathing if stuck in traffic
      if (car.status === 'waiting_traffic' && car.repathCooldown <= 0) {
        const currentRoadId = `${currentIntId}->${nextIntId}`;
        const currentRoad = this.roads.get(currentRoadId);
        if (currentRoad && currentRoad.congestion > 0.5) {
           const newPath = this.findPath(currentIntId, car.path[car.path.length - 1]);
           if (newPath && newPath.length > 1 && newPath[1] !== nextIntId) {
             car.path = newPath;
             car.currentPathIndex = 0;
             car.repathCooldown = 5000; // Don't repath too often
             continue; // Skip rest of update for this tick to recalculate next tick
           }
        }
        car.repathCooldown = 1000;
      }

      // Calculate direction
      const dx = nextInt.x - currentInt.x;
      const dy = nextInt.y - currentInt.y;
      
      // Distance to next intersection
      const distToNext = Math.sqrt(Math.pow(nextInt.x - car.x, 2) + Math.pow(nextInt.y - car.y, 2));
      
      let targetSpeed = car.maxSpeed;
      car.status = 'moving';

      // 1. Check traffic light if close to intersection
      if (distToNext < 0.3) {
        const isNS = dy !== 0;
        const lightState = nextInt.lightState;
        // 0: NS Green, 1: NS Yellow, 2: NS Red, 3: NS Red/Yellow
        const isGreen = isNS ? (lightState === 0) : (lightState === 2);
        const isYellow = isNS ? (lightState === 1) : (lightState === 3);
        
        if (!isGreen && !isYellow) {
          targetSpeed = 0;
          car.status = 'waiting_light';
        } else if (isYellow) {
          targetSpeed = car.maxSpeed * 0.5;
        }
      }

      // 2. Check car ahead (collision avoidance with proper separation)
      let carAhead: Car | null = null;
      let minGap = Infinity;

      for (const otherCar of this.cars) {
        if (otherCar.id === car.id) continue;
        
        // Check if on same road segment (same current and next intersection)
        const sameSegment = otherCar.currentPathIndex === car.currentPathIndex && 
                           otherCar.path[otherCar.currentPathIndex + 1] === nextIntId;
        
        // Also check if other car just entered from previous segment
        const otherCurrentInt = otherCar.path[otherCar.currentPathIndex];
        const otherNextInt = otherCar.path[otherCar.currentPathIndex + 1];
        const otherOnSameRoad = (otherCurrentInt === currentIntId && otherNextInt === nextIntId);
        
        if (!sameSegment && !otherOnSameRoad) continue;
        
        // Calculate actual Euclidean distance between cars
        const dxCar = otherCar.x - car.x;
        const dyCar = otherCar.y - car.y;
        const distBetweenCars = Math.sqrt(dxCar * dxCar + dyCar * dyCar);
        
        // Only care about cars ahead (positive dot product with movement direction)
        const dotProduct = dxCar * dx + dyCar * dy;
        
        if (dotProduct > 0 && distBetweenCars < minGap) {
          minGap = distBetweenCars;
          carAhead = otherCar;
        }
      }

      if (carAhead) {
        const safeGap = 0.15 + (car.speed * 3); // Smaller gap for tighter traffic flow
        
        if (minGap < safeGap) {
          // Progressive slowdown based on gap
          const slowdownFactor = Math.max(0.3, (minGap - 0.08) / safeGap);
          targetSpeed = Math.min(targetSpeed, carAhead.speed * slowdownFactor);
          
          if (minGap < 0.12) {
            targetSpeed = 0;
            car.status = 'waiting_traffic';
          }
          
          // Lane changing only when moving - NOT when stopped in queue
          if (car.speed > car.maxSpeed * 0.3 && minGap < 0.3) {
            // Check if car ahead is blocking and we can go around
            if (Math.abs(carAhead.laneOffset) > 0.1) {
              const desiredOffset = carAhead.laneOffset > 0 ? -0.18 : 0.18;
              car.targetLaneOffset = desiredOffset;
            }
          }
        } else {
          // Return to center lane gradually when gap is good
          car.targetLaneOffset = car.targetLaneOffset * 0.92;
          if (Math.abs(car.targetLaneOffset) < 0.02) car.targetLaneOffset = 0;
        }
      } else {
        // Return to center when clear
        car.targetLaneOffset = car.targetLaneOffset * 0.95;
        if (Math.abs(car.targetLaneOffset) < 0.02) car.targetLaneOffset = 0;
      }

      // Slower, more natural Lane Changing
      const laneChangeSpeed = 0.002 * dt;
      if (car.laneOffset < car.targetLaneOffset) {
        car.laneOffset = Math.min(car.targetLaneOffset, car.laneOffset + laneChangeSpeed);
      } else if (car.laneOffset > car.targetLaneOffset) {
        car.laneOffset = Math.max(car.targetLaneOffset, car.laneOffset - laneChangeSpeed);
      }

      // Smoother Acceleration / Deceleration
      const accelRate = 0.00005 * dt;
      const decelRate = 0.00015 * dt;
      
      if (car.speed < targetSpeed) {
        car.speed = Math.min(targetSpeed, car.speed + accelRate);
      } else if (car.speed > targetSpeed) {
        car.speed = Math.max(targetSpeed, car.speed - decelRate);
      }

      // Move
      const moveDist = car.speed * (dt / 16); // Normalize to ~60fps
      
      if (distToNext <= moveDist) {
        // Reached intersection
        car.x = nextInt.x;
        car.y = nextInt.y;
        car.currentPathIndex++;
        car.laneOffset = 0; // Reset lane offset at intersection
        car.targetLaneOffset = 0;
      } else {
        car.x += dx * moveDist;
        car.y += dy * moveDist;
      }

      // Update road congestion
      const roadId = `${currentIntId}->${nextIntId}`;
      const road = this.roads.get(roadId);
      if (road) {
        road.congestion = Math.min(1, road.congestion + 0.005);
        // Pollution increases more when cars are slow/stopped
        const pollutionAdd = car.speed < car.maxSpeed * 0.2 ? 0.005 : 0.001;
        road.pollution = Math.min(1, road.pollution + pollutionAdd);
      }
    }
  }

  updateSensors(dt: number) {
    let totalCongestion = 0;
    let totalPollution = 0;
    
    for (const road of this.roads.values()) {
      road.pollution *= 0.99; // Decay pollution slowly
      totalCongestion += road.congestion;
      totalPollution += road.pollution;
    }

    this.totalCars = this.cars.length;
    this.averageCongestion = this.roads.size > 0 ? totalCongestion / this.roads.size : 0;
    this.averagePollution = this.roads.size > 0 ? totalPollution / this.roads.size : 0;
  }
}
