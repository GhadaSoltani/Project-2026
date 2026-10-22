import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useEffect, useRef } from 'react'

// Register only what the app uses, to keep the bundle small.
echarts.use([BarChart, LineChart, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, CanvasRenderer])

const BASE = {
  textStyle: { fontFamily: 'Inter Variable, system-ui, sans-serif', color: '#3b404a' },
  animationDuration: 600,
}

// Minimal ECharts wrapper: one instance per mount, resized with its container.
export default function Chart({ option, height = 300, onClick }) {
  const ref = useRef(null)
  const chart = useRef(null)

  useEffect(() => {
    chart.current = echarts.init(ref.current, null, { renderer: 'canvas' })
    const observer = new ResizeObserver(() => chart.current?.resize())
    observer.observe(ref.current)
    return () => {
      observer.disconnect()
      chart.current?.dispose()
    }
  }, [])

  useEffect(() => {
    chart.current?.setOption({ ...BASE, ...option }, true)
  }, [option])

  useEffect(() => {
    if (!onClick || !chart.current) return
    chart.current.on('click', onClick)
    return () => chart.current?.off('click', onClick)
  }, [onClick])

  return <div ref={ref} className="chart" style={{ height }} />
}
