// The guilloche seal of the wallet card and the Home balance: four rings of 12 petals.
const PETALS = [[100, 33], [92, 25], [82, 17], [70, 9]];

// frameClass: the look of the one firm ring around the petals.
export function Seal({ frameClass }) {
  return (
    <>
      {PETALS.map(([length, width]) =>
        Array.from({ length: 12 }, (_, index) => (
          <ellipse key={`${length}-${index}`} cy={-length / 2} rx={width} ry={length / 2} transform={`rotate(${index * 30})`} />
        )),
      )}
      <circle r="100" />
      <circle r="104" className={frameClass} />
      <circle r="16" />
    </>
  );
}
