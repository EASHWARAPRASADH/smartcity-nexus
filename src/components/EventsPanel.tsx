import React from 'react';
import { CityEvent, EventType } from '../lib/simulation';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { ScrollArea } from './ui/scroll-area';
import { 
  AlertTriangle, 
  Construction, 
  Ambulance, 
  PartyPopper, 
  Tent,
  Clock,
  MapPin
} from 'lucide-react';

interface EventsPanelProps {
  events: CityEvent[];
  isGuest: boolean;
}

const eventIcons: Record<EventType, React.ReactNode> = {
  emergency: <Ambulance className="w-4 h-4" />,
  accident: <AlertTriangle className="w-4 h-4" />,
  construction: <Construction className="w-4 h-4" />,
  parade: <PartyPopper className="w-4 h-4" />,
  festival: <Tent className="w-4 h-4" />,
};

const eventColors: Record<EventType, string> = {
  emergency: 'bg-destructive/15 text-destructive border-destructive/25',
  accident: 'bg-chart-4/15 text-chart-4 border-chart-4/25',
  construction: 'bg-chart-5/15 text-chart-5 border-chart-5/25',
  parade: 'bg-chart-2/15 text-chart-2 border-chart-2/25',
  festival: 'bg-primary/15 text-primary border-primary/25',
};

const severityColors = {
  low: 'bg-chart-2/20 text-chart-2',
  medium: 'bg-chart-4/20 text-chart-4',
  high: 'bg-destructive/20 text-destructive',
};

export function EventsPanel({ events, isGuest }: EventsPanelProps) {
  if (isGuest) {
    return (
      <Card className="bg-card border-border h-full">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-muted-foreground" />
            City Events
          </CardTitle>
        </CardHeader>
        <CardContent className="h-[200px] flex items-center justify-center">
          <p className="text-sm text-muted-foreground">Sign in to view live city events</p>
        </CardContent>
      </Card>
    );
  }

  const formatTimeRemaining = (event: CityEvent): string => {
    const elapsed = performance.now() - event.startTime;
    const remaining = Math.max(0, event.duration - elapsed);
    const seconds = Math.ceil(remaining / 1000);
    return `${seconds}s`;
  };

  return (
    <Card className="bg-card border-border h-full flex flex-col">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-chart-4" />
          Active City Events
          {events.length > 0 && (
            <Badge variant="outline" className="ml-auto text-xs bg-chart-4/10 text-chart-4 border-chart-4/30">
              {events.length} active
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 p-0">
        <ScrollArea className="h-[200px] px-4 py-2">
          {events.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-muted-foreground italic">
              No active events. Random events will spawn automatically during simulation.
            </div>
          ) : (
            <div className="space-y-2">
              {events.map((event) => (
                <div
                  key={event.id}
                  className={`p-3 rounded-md border ${eventColors[event.type]} transition-all`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded bg-foreground/10">
                        {eventIcons[event.type]}
                      </div>
                      <div>
                        <p className="text-sm font-medium capitalize">
                          {event.type}
                        </p>
                        <p className="text-xs opacity-80 line-clamp-1">
                          {event.description}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className={`text-[10px] ${severityColors[event.severity]}`}>
                      {event.severity}
                    </Badge>
                  </div>
                  
                  <div className="flex items-center gap-3 mt-2 text-[10px] opacity-70">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      [{event.x}, {event.y}]
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatTimeRemaining(event)} remaining
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
