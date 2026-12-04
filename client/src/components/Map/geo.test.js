import { groupByCity } from './geo';

const pin = (id, name, lat, lng) => ({ id, place: { lat: lat + 0.01, lng, city: { name, lat, lng } } });

test('books group under their city; same-named cities elsewhere stay apart', () => {
  const groups = groupByCity([pin('a', 'Kyiv', 50.45, 30.52), pin('b', 'Lviv', 49.84, 24.03), pin('c', 'Kyiv', 50.45, 30.52), pin('d', 'Paris', 33.66, -95.55), pin('e', 'Paris', 48.86, 2.35)]);
  expect(groups.map((g) => [g.name, g.pins.map((p) => p.id)])).toEqual([
    ['Kyiv', ['a', 'c']], ['Lviv', ['b']], ['Paris', ['d']], ['Paris', ['e']],
  ]);
  expect(groups[0]).toMatchObject({ lat: 50.45, lng: 30.52 });
});
