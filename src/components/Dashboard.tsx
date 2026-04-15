import React from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface DashboardProps {
  data: { time: string; congestion: number; pollution: number; cars: number }[];
}

export function Dashboard({ data }: DashboardProps) {
  return (
    <div className="flex flex-col gap-2 h-full w-full">
      <div className="bg-muted p-2 rounded-md border border-border flex-1 min-h-0">
        <h3 className="text-[10px] font-medium text-muted-foreground mb-1 uppercase tracking-wider">Congestion & Pollution</h3>
        <div className="h-[calc(100%-20px)] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="time" stroke="hsl(var(--muted-foreground))" fontSize={10} tick={{fill: 'hsl(var(--muted-foreground))'}} />
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={10} tick={{fill: 'hsl(var(--muted-foreground))'}} />
              <Tooltip 
                contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', color: 'hsl(var(--foreground))', fontSize: '12px' }}
                itemStyle={{ color: 'hsl(var(--foreground))' }}
              />
              <Line type="monotone" dataKey="congestion" stroke="#ef4444" strokeWidth={2} dot={false} name="Congestion" />
              <Line type="monotone" dataKey="pollution" stroke="#eab308" strokeWidth={2} dot={false} name="Pollution" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      
      <div className="bg-muted p-2 rounded-md border border-border flex-1 min-h-0">
        <h3 className="text-[10px] font-medium text-muted-foreground mb-1 uppercase tracking-wider">Active Vehicles</h3>
        <div className="h-[calc(100%-20px)] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="time" stroke="hsl(var(--muted-foreground))" fontSize={10} tick={{fill: 'hsl(var(--muted-foreground))'}} />
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={10} tick={{fill: 'hsl(var(--muted-foreground))'}} />
              <Tooltip 
                contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', color: 'hsl(var(--foreground))', fontSize: '12px' }}
                itemStyle={{ color: 'hsl(var(--foreground))' }}
              />
              <Line type="stepAfter" dataKey="cars" stroke="#3b82f6" strokeWidth={2} dot={false} name="Cars" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
