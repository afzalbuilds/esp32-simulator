// It uses a function of the first tab, and one of a later tab.
int second(int n) {
  Point p = { n, 0 };
  return distance(p) + third();
}
