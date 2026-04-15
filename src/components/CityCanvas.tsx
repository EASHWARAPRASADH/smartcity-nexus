import React, { useEffect, useRef, useState } from 'react';
import { CitySimulation, CityEvent, EventType } from '../lib/simulation';

interface CityCanvasProps {
  simulation: CitySimulation;
}

// Event icons as SVG paths for canvas rendering
const eventIcons: Record<EventType, string> = {
  parade: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z', // Celebration checkmark
  construction: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5', // Road/work layers
  emergency: 'M12 2L2 22h20L12 2zm0 3.5L18.5 20h-13L12 5.5zM11 10v6h2v-6h-2z', // Warning triangle
  accident: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z', // Alert circle
  festival: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z', // Star
};

const eventColors: Record<EventType, string> = {
  parade: '#8b5cf6', // violet
  construction: '#f59e0b', // amber
  emergency: '#ef4444', // red
  accident: '#dc2626', // dark red
  festival: '#ec4899', // pink
};

export function CityCanvas({ simulation }: CityCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setDimensions({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let lastTime = performance.now();

    const render = (time: number) => {
      const dt = time - lastTime;
      lastTime = time;

      simulation.tick(dt);

      // Clear
      ctx.fillStyle = '#1e293b'; // slate-800
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const cellWidth = canvas.width / simulation.gridWidth;
      const cellHeight = canvas.height / simulation.gridHeight;

      // Draw Zones
      simulation.zones.forEach(zone => {
        const x = zone.x * cellWidth + cellWidth / 2;
        const y = zone.y * cellHeight + cellHeight / 2;
        const w = cellWidth;
        const h = cellHeight;
        
        ctx.fillStyle = getZoneColor(zone.type);
        ctx.fillRect(x, y, w, h);
        
        // Zone label
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = `${Math.max(10, cellWidth / 10)}px Inter`;
        ctx.textAlign = 'center';
        ctx.fillText(zone.type, x + w/2, y + h/2);
      });

      // Draw Roads
      ctx.strokeStyle = '#334155'; // slate-700
      ctx.lineWidth = Math.max(10, Math.min(cellWidth, cellHeight) / 4);
      ctx.lineCap = 'round';
      
      simulation.roads.forEach(road => {
        const [fx, fy] = road.from.split(',').map(Number);
        const [tx, ty] = road.to.split(',').map(Number);
        
        ctx.beginPath();
        ctx.moveTo(fx * cellWidth + cellWidth / 2, fy * cellHeight + cellHeight / 2);
        ctx.lineTo(tx * cellWidth + cellWidth / 2, ty * cellHeight + cellHeight / 2);
        ctx.stroke();

        // Draw congestion/pollution overlay
        if (road.congestion > 0.2 || road.pollution > 0.2) {
          ctx.strokeStyle = `rgba(239, 68, 68, ${road.congestion * 0.5})`; // red
          ctx.lineWidth = Math.max(5, Math.min(cellWidth, cellHeight) / 8);
          ctx.stroke();
        }
      });

      // Draw Intersections (Traffic Lights)
      simulation.intersections.forEach(int => {
        const x = int.x * cellWidth + cellWidth / 2;
        const y = int.y * cellHeight + cellHeight / 2;
        const radius = Math.max(6, Math.min(cellWidth, cellHeight) / 8);
        
        ctx.fillStyle = '#0f172a'; // slate-900
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();

        const lightW = radius * 0.6;
        const lightH = radius * 0.3;

        // NS Light
        ctx.fillStyle = getLightColor(int.lightState === 0 || int.lightState === 1 ? int.lightState : 2);
        ctx.fillRect(x - lightW/2, y - radius + 2, lightW, lightH);
        ctx.fillRect(x - lightW/2, y + radius - lightH - 2, lightW, lightH);
        
        // EW Light
        ctx.fillStyle = getLightColor(int.lightState === 2 || int.lightState === 3 ? (int.lightState - 2) : 2);
        ctx.fillRect(x - radius + 2, y - lightW/2, lightH, lightW);
        ctx.fillRect(x + radius - lightH - 2, y - lightW/2, lightH, lightW);
      });

      // Draw Cars
      simulation.cars.forEach(car => {
        const x = car.x * cellWidth + cellWidth / 2;
        const y = car.y * cellHeight + cellHeight / 2;
        const carL = Math.max(8, Math.min(cellWidth, cellHeight) / 6);
        const carW = carL * 0.6;
        
        ctx.fillStyle = car.color;
        
        // Determine direction for rotation
        const currentInt = simulation.intersections.get(car.path[car.currentPathIndex]);
        const nextInt = simulation.intersections.get(car.path[car.currentPathIndex + 1]);
        
        let angle = 0;
        if (currentInt && nextInt) {
            angle = Math.atan2(nextInt.y - currentInt.y, nextInt.x - currentInt.x);
        }

        const perpAngle = angle + Math.PI / 2;
        const offsetX = Math.cos(perpAngle) * (car.laneOffset || 0) * cellWidth;
        const offsetY = Math.sin(perpAngle) * (car.laneOffset || 0) * cellHeight;

        ctx.save();
        ctx.translate(x + offsetX, y + offsetY);
        ctx.rotate(angle);
        
        // Car body
        ctx.beginPath();
        ctx.roundRect(-carL/2, -carW/2, carL, carW, 2);
        ctx.fill();
        
        // Headlights
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillRect(carL/2 - 2, -carW/2 + 1, 2, 2);
        ctx.fillRect(carL/2 - 2, carW/2 - 3, 2, 2);
        
        // Brakelights if waiting
        if (car.status !== 'moving') {
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(-carL/2, -carW/2 + 1, 2, 2);
            ctx.fillRect(-carL/2, carW/2 - 3, 2, 2);
        }

        ctx.restore();
      });

      // Draw Events (on top of everything)
      simulation.events.forEach((event: CityEvent) => {
        const x = event.x * cellWidth + cellWidth / 2;
        const y = event.y * cellHeight + cellHeight / 2;
        const eventSize = Math.max(20, Math.min(cellWidth, cellHeight) / 3);
        
        // Draw pulsing effect for active events
        const pulsePhase = (time % 1000) / 1000;
        const pulseRadius = eventSize * (0.8 + pulsePhase * 0.4);
        const alpha = 0.3 - pulsePhase * 0.2;
        
        ctx.fillStyle = eventColors[event.type] + Math.floor(alpha * 255).toString(16).padStart(2, '0');
        ctx.beginPath();
        ctx.arc(x + cellWidth/2, y + cellHeight/2, pulseRadius, 0, Math.PI * 2);
        ctx.fill();
        
        // Draw event marker background
        ctx.fillStyle = eventColors[event.type];
        ctx.beginPath();
        ctx.arc(x + cellWidth/2, y + cellHeight/2, eventSize * 0.6, 0, Math.PI * 2);
        ctx.fill();
        
        // Draw border
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // Draw simple icon representation
        ctx.fillStyle = '#ffffff';
        ctx.font = `${eventSize * 0.5}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // Use emoji icons for different event types
        const icon = getEventIcon(event.type);
        ctx.fillText(icon, x + cellWidth/2, y + cellHeight/2);
        
        // Draw affected roads with highlight
        ctx.strokeStyle = eventColors[event.type] + '40'; // 25% opacity
        ctx.lineWidth = Math.max(6, Math.min(cellWidth, cellHeight) / 5);
        event.affectedRoads.forEach(roadId => {
          const road = simulation.roads.get(roadId);
          if (road) {
            const [fx, fy] = road.from.split(',').map(Number);
            const [tx, ty] = road.to.split(',').map(Number);
            ctx.beginPath();
            ctx.moveTo(fx * cellWidth + cellWidth / 2, fy * cellHeight + cellHeight / 2);
            ctx.lineTo(tx * cellWidth + cellWidth / 2, ty * cellHeight + cellHeight / 2);
            ctx.stroke();
          }
        });
      });

      animationFrameId = requestAnimationFrame(render);
    };

    render(performance.now());

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [simulation, dimensions]);

  return (
    <div ref={containerRef} className="w-full h-full absolute inset-0">
      <canvas 
        ref={canvasRef} 
        width={dimensions.width} 
        height={dimensions.height} 
        className="w-full h-full bg-slate-800"
      />
    </div>
  );
}

function getZoneColor(type: string) {
  switch (type) {
    case 'residential': return '#334155'; // slate-700
    case 'commercial': return '#1e40af'; // blue-800
    case 'industrial': return '#78350f'; // amber-900
    case 'park': return '#166534'; // green-800
    case 'hospital': return '#991b1b'; // red-800
    case 'downtown': return '#4c1d95'; // violet-900
    default: return '#334155';
  }
}

function getLightColor(state: number) {
  switch (state) {
    case 0: return '#22c55e'; // green
    case 1: return '#eab308'; // yellow
    case 2: return '#ef4444'; // red
    default: return '#ef4444';
  }
}

function getEventIcon(type: EventType): string {
  switch (type) {
    case 'emergency': return '🚑';
    case 'accident': return '⚠️';
    case 'construction': return '🚧';
    case 'parade': return '🎉';
    case 'festival': return '🎪';
    default: return '📍';
  }
}
