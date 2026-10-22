import L from 'leaflet'
import { useEffect } from 'react'
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { BAND_COLORS, fmtScore } from '../lib/format'

const TUNISIA = [34.1, 9.6]
// Esri light-gray canvas: a neutral basemap (no API key) that lets the points stand out.
const TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'
const ATTRIBUTION = 'Tiles &copy; Esri'

function Tiles() {
  return <TileLayer url={TILES} attribution={ATTRIBUTION} maxZoom={16} />
}

// Thousands of points are drawn imperatively on one canvas layer, which is far
// faster than one React component per marker.
function PointsLayer({ points, onSelect }) {
  const map = useMap()

  useEffect(() => {
    const renderer = L.canvas({ padding: 0.3 })
    const layer = L.layerGroup()
    points.forEach(([id, lat, lng, score, band]) => {
      const marker = L.circleMarker([lat, lng], {
        renderer,
        radius: band === 'A' ? 4.5 : band === 'B' ? 3.6 : 3,
        color: '#fff',
        weight: 0.6,
        fillColor: BAND_COLORS[band],
        fillOpacity: band === 'D' ? 0.55 : 0.88,
      })
      marker.bindTooltip(`Score ${fmtScore(score)} · Band ${band}`, { direction: 'top', offset: [0, -4] })
      marker.on('click', () => onSelect?.(id))
      layer.addLayer(marker)
    })
    layer.addTo(map)
    return () => layer.remove()
  }, [map, points, onSelect])

  return null
}

export function ProspectMap({ points, onSelect }) {
  return (
    <MapContainer center={TUNISIA} zoom={6.4} zoomSnap={0.2} className="map" scrollWheelZoom>
      <Tiles />
      <PointsLayer points={points} onSelect={onSelect} />
    </MapContainer>
  )
}

export function PinMap({ lat, lng, color = '#e30613', className = 'mini-map', zoom = 12 }) {
  return (
    <MapContainer key={`${lat},${lng}`} center={[lat, lng]} zoom={zoom} className={className}
      zoomControl={false} attributionControl={false}>
      <Tiles />
      <CircleMarker center={[lat, lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }} />
    </MapContainer>
  )
}

function ClickToPick({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) })
  return null
}

function Recenter({ center }) {
  const map = useMap()
  useEffect(() => {
    map.setView(center, map.getZoom())
  }, [map, center])
  return null
}

export function LocationPicker({ lat, lng, onPick }) {
  return (
    <MapContainer center={[lat, lng]} zoom={9} className="loc-map" attributionControl={false}>
      <Tiles />
      <Recenter center={[lat, lng]} />
      <ClickToPick onPick={onPick} />
      <CircleMarker center={[lat, lng]} radius={8} pathOptions={{ color: '#fff', weight: 2, fillColor: '#14161b', fillOpacity: 1 }} />
    </MapContainer>
  )
}
