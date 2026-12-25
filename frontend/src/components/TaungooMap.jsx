import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TAUNGOO_CENTER, VEHICLE_ICONS } from '../utils/taungoo';

function makeBadgeIcon(emoji, bgColor, ringColor = '#ffffff') {
  return L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="
      width:36px;height:36px;border-radius:9999px;
      background:${bgColor};border:3px solid ${ringColor};
      box-shadow:0 4px 12px rgba(0,0,0,0.22);
      display:flex;align-items:center;justify-content:center;
      font-size:17px;transform:translate(-50%,-50%);
    ">${emoji}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

const pickupIcon = makeBadgeIcon('📍', '#059669');
const destinationIcon = makeBadgeIcon('🏁', '#e11d48');

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      if (onMapClick) {
        onMapClick({ lat: Number(e.latlng.lat.toFixed(5)), lng: Number(e.latlng.lng.toFixed(5)) });
      }
    },
  });
  return null;
}

function RecenterMap({ center, boundsPoints }) {
  const map = useMap();
  useEffect(() => {
    if (boundsPoints && boundsPoints.length >= 2) {
      map.fitBounds(boundsPoints, { padding: [45, 45], maxZoom: 15, animate: true });
    } else if (center) {
      map.panTo(center, { animate: true });
    }
  }, [center, boundsPoints, map]);
  return null;
}

export default function TaungooMap({
  pickup,
  destination,
  drivers = [],
  selectedDriverId = null,
  onSelectDriver = null,
  onMapClick = null,
  singlePin = null,
  heightClass = 'h-[400px]',
  fitAllPins = false,
  tripStatus = null,
}) {
  const routeLine =
    pickup && destination
      ? [
          [pickup.lat, pickup.lng],
          [destination.lat, destination.lng],
        ]
      : null;

  const activeDriverLoc =
    drivers.length === 1 && drivers[0]?.location?.latitude != null && drivers[0]?.location?.longitude != null
      ? [drivers[0].location.latitude, drivers[0].location.longitude]
      : null;

  const driverTrackLine =
    activeDriverLoc && (pickup || destination)
      ? [
          activeDriverLoc,
          tripStatus === 'in_progress' && destination
            ? [destination.lat, destination.lng]
            : pickup
            ? [pickup.lat, pickup.lng]
            : [destination.lat, destination.lng],
        ]
      : null;

  const boundsPoints = fitAllPins
    ? [
        ...(pickup ? [[pickup.lat, pickup.lng]] : []),
        ...(destination ? [[destination.lat, destination.lng]] : []),
        ...(activeDriverLoc ? [activeDriverLoc] : []),
      ]
    : null;

  const focusCenter = singlePin
    ? [singlePin.lat, singlePin.lng]
    : pickup
    ? [pickup.lat, pickup.lng]
    : TAUNGOO_CENTER;

  return (
    <div className={`w-full ${heightClass} rounded-2xl overflow-hidden border border-slate-200 shadow-sm relative`}>
      <MapContainer center={focusCenter} zoom={14} scrollWheelZoom className="w-full h-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <RecenterMap center={focusCenter} boundsPoints={boundsPoints} />
        {onMapClick && <MapClickHandler onMapClick={onMapClick} />}

        {singlePin && (
          <Marker position={[singlePin.lat, singlePin.lng]} icon={pickupIcon}>
            <Popup>
              <div className="text-xs font-semibold">{singlePin.label || 'Current Location'}</div>
            </Popup>
          </Marker>
        )}

        {pickup && (
          <Marker position={[pickup.lat, pickup.lng]} icon={pickupIcon}>
            <Popup>
              <div className="text-xs">
                <p className="font-bold text-emerald-700">Pickup</p>
                <p>{pickup.address}</p>
              </div>
            </Popup>
          </Marker>
        )}

        {destination && (
          <Marker position={[destination.lat, destination.lng]} icon={destinationIcon}>
            <Popup>
              <div className="text-xs">
                <p className="font-bold text-rose-600">Destination</p>
                <p>{destination.address}</p>
              </div>
            </Popup>
          </Marker>
        )}

        {routeLine && (
          <Polyline
            positions={routeLine}
            pathOptions={{ color: '#059669', weight: 4, dashArray: '8 8', opacity: 0.85 }}
          />
        )}

        {driverTrackLine && (
          <Polyline
            positions={driverTrackLine}
            pathOptions={{ color: '#0284c7', weight: 4, opacity: 0.9 }}
          />
        )}

        {drivers.map((drv) => {
          if (!drv.location) return null;
          const vtCode = drv.vehicle?.vehicle_type?.code || 'taxi';
          const isSelected = selectedDriverId === drv.driver_id;
          const icon = makeBadgeIcon(
            VEHICLE_ICONS[vtCode] || '🚗',
            isSelected ? '#0f172a' : '#f59e0b',
            isSelected ? '#10b981' : '#ffffff'
          );
          return (
            <Marker
              key={drv.driver_id}
              position={[drv.location.latitude, drv.location.longitude]}
              icon={icon}
              eventHandlers={{
                click: () => {
                  if (onSelectDriver) onSelectDriver(drv.driver_id);
                },
              }}
            >
              <Popup>
                <div className="text-xs space-y-1 min-w-[150px]">
                  <p className="font-bold text-slate-900">{drv.full_name}</p>
                  <p className="text-slate-600">
                    {drv.vehicle?.brand} {drv.vehicle?.model} ({drv.vehicle?.plate_number})
                  </p>
                  <p className="text-amber-600 font-semibold">★ {drv.rating_avg} · {drv.total_trips} trips</p>
                  {drv.distance_km !== null && drv.distance_km !== undefined && (
                    <p className="text-emerald-700 font-semibold">{drv.distance_km} km away</p>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
