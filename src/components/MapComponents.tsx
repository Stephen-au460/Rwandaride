import { useEffect, useRef } from 'react';
import { useMap } from '@vis.gl/react-google-maps';

interface PolylineProps {
  key?: any;
  path: { lat: number; lng: number }[];
  strokeColor: string;
  strokeOpacity?: number;
  strokeWeight?: number;
}

export function Polyline({
  path,
  strokeColor,
  strokeOpacity = 1.0,
  strokeWeight = 3
}: PolylineProps) {
  const map = useMap();
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map) return;

    const polyline = new google.maps.Polyline({
      path,
      strokeColor,
      strokeOpacity,
      strokeWeight,
    });

    polyline.setMap(map);
    polylineRef.current = polyline;

    return () => {
      polyline.setMap(null);
    };
  }, [map, path, strokeColor, strokeOpacity, strokeWeight]);

  return null;
}

interface CircleProps {
  key?: any;
  center: { lat: number; lng: number };
  radius: number;
  strokeColor?: string;
  strokeOpacity?: number;
  strokeWeight?: number;
  fillColor?: string;
  fillOpacity?: number;
}

export function Circle({
  center,
  radius,
  strokeColor = '#f43f5e',
  strokeOpacity = 0.8,
  strokeWeight = 1.5,
  fillColor = '#f43f5e',
  fillOpacity = 0.15
}: CircleProps) {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map) return;

    const circle = new google.maps.Circle({
      center,
      radius,
      strokeColor,
      strokeOpacity,
      strokeWeight,
      fillColor,
      fillOpacity,
    });

    circle.setMap(map);
    circleRef.current = circle;

    return () => {
      circle.setMap(null);
    };
  }, [map, center, radius, strokeColor, strokeOpacity, strokeWeight, fillColor, fillOpacity]);

  return null;
}
