import { GizmoHelper, GizmoViewport, Grid, Line } from '@react-three/drei'

interface GridAndAxesProps {
  showGrid: boolean
  showAxes: boolean
}

function GridAndAxes({ showGrid, showAxes }: GridAndAxesProps) {
  return (
    <>
      {showGrid && (
        <Grid
          infiniteGrid
          cellSize={1}
          sectionSize={5}
          cellThickness={0.6}
          sectionThickness={1.2}
          fadeDistance={36}
          fadeStrength={1.5}
          cellColor="#334763"
          sectionColor="#398bff"
          position={[0, -0.002, 0]}
        />
      )}

      {showAxes && (
        <group name="world-axes">
          {/* X axis (Red) */}
          <Line
            points={[
              [-6, 0.004, 0],
              [6, 0.004, 0],
            ]}
            color="#ef4444"
            lineWidth={1.5}
          />
          {/* Y axis (Green - vertical up) */}
          <Line
            points={[
              [0, 0, 0],
              [0, 5, 0],
            ]}
            color="#22c55e"
            lineWidth={1.5}
          />
          {/* Z axis (Blue) */}
          <Line
            points={[
              [0, 0.004, -6],
              [0, 0.004, 6],
            ]}
            color="#3b82f6"
            lineWidth={1.5}
          />
        </group>
      )}

      <GizmoHelper alignment="bottom-right" margin={[72, 72]}>
        <GizmoViewport
          axisColors={['#ef4444', '#22c55e', '#3b82f6']}
          labelColor="#f8fafc"
        />
      </GizmoHelper>
    </>
  )
}

export default GridAndAxes
