/**
 * The app's mark, drawn in code (no image files): warm lights on a dark page, like a few
 * fireflies at night, or a window lit at home. The same drawing at every size.
 */
export function IconArt({ size, padded = false }: { size: number; padded?: boolean }) {
  const unit = padded ? size * 0.8 : size;
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#14110d",
        borderRadius: padded ? 0 : size * 0.22,
      }}
    >
      <div style={{ width: unit, height: unit, position: "relative", display: "flex" }}>
        <div
          style={{
            position: "absolute",
            left: unit * 0.3,
            top: unit * 0.3,
            width: unit * 0.4,
            height: unit * 0.4,
            borderRadius: "50%",
            background: "radial-gradient(circle, #ffe2a3 0%, #f0b44a 38%, rgba(240,180,74,0.25) 62%, rgba(240,180,74,0) 72%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: unit * 0.66,
            top: unit * 0.2,
            width: unit * 0.13,
            height: unit * 0.13,
            borderRadius: "50%",
            background: "radial-gradient(circle, #ffe2a3 0%, #f0b44a 45%, rgba(240,180,74,0) 72%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: unit * 0.22,
            top: unit * 0.66,
            width: unit * 0.09,
            height: unit * 0.09,
            borderRadius: "50%",
            background: "radial-gradient(circle, #ffe2a3 0%, #f0b44a 45%, rgba(240,180,74,0) 72%)",
          }}
        />
      </div>
    </div>
  );
}
