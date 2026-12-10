import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin } from 'lucide-react';

export const CAMPUS_LANDMARKS = [
  { name: 'Main College Library', lat: 37.8719, lng: -122.2595 },
  { name: 'College Library Entrance', lat: 37.8721, lng: -122.2592 },
  { name: 'Science Auditorium', lat: 37.8732, lng: -122.2578 },
  { name: 'Engineering Quad', lat: 37.8741, lng: -122.2588 },
  { name: 'Campus Central Cafe', lat: 37.8705, lng: -122.2608 },
  { name: 'Student Union Counter', lat: 37.8698, lng: -122.2596 },
];

interface LocationPickerProps {
  latitude: number;
  longitude: number;
  locationName: string;
  onChange: (lat: number, lng: number, name?: string) => void;
}

export function LocationPicker({ latitude, longitude, locationName, onChange }: LocationPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current).setView([latitude, longitude], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'custom-map-pin',
      html: `<div style="width:26px;height:26px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.35);"></div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });

    const marker = L.marker([latitude, longitude], { icon: pinIcon }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      onChange(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (markerRef.current && mapRef.current) {
      markerRef.current.setLatLng([latitude, longitude]);
      mapRef.current.panTo([latitude, longitude], { animate: true });
    }
  }, [latitude, longitude]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {CAMPUS_LANDMARKS.map((lm) => {
          const active = locationName.toLowerCase().includes(lm.name.toLowerCase());
          return (
            <button
              key={lm.name}
              type="button"
              onClick={() => onChange(lm.lat, lm.lng, lm.name)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
              }`}
            >
              <MapPin className="h-3 w-3" />
              {lm.name}
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
        <div ref={containerRef} className="h-56 w-full z-0" />
      </div>
      <p className="text-xs text-slate-500">
        Click anywhere on the OpenStreetMap above or select a campus landmark. Coordinates:{' '}
        <span className="font-mono text-slate-700">
          {latitude.toFixed(5)}, {longitude.toFixed(5)}
        </span>
      </p>
    </div>
  );
}
