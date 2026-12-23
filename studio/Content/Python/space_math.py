"""Where everything in the universe is, seen from the camera (M16a, ADR 062). Plain numbers and no Unreal, so it is tested alone.

Each place knows its middle and its size in the radius of the place around it. The camera is kept the same way, inside the
smallest place around it, so nothing is ever rounded away: a tower and a galaxy are never put into one huge number."""
import math

IN, OUT = 2.5, 3.2  # the camera changes into a place nearer than IN of its radii, and back out beyond OUT


def add(a, b, k=1.0):
    return (a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k)


def mul(a, k):
    return (a[0] * k, a[1] * k, a[2] * k)


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def length(a):
    return math.sqrt(dot(a, a))


def unit(a, other=(0.0, 0.0, 1.0)):
    n = length(a)
    return mul(a, 1 / n) if n > 0 else other


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def slerp(a, b, t):
    """From one direction to another, evenly. Opposite ones go around the side."""
    c = max(-1.0, min(1.0, dot(a, b)))
    if c > 0.99999:
        return b
    if c < -0.9999:
        side = unit(cross(a, (0.0, 0.0, 1.0) if abs(a[2]) < 0.9 else (1.0, 0.0, 0.0)))
        return slerp(a, side, t * 2) if t < 0.5 else slerp(side, b, t * 2 - 1)
    w = math.acos(c)
    return unit(add(mul(a, math.sin((1 - t) * w)), b, math.sin(t * w)))


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))  # also downwards, when b is below a
    return t * t * (3 - 2 * t)


def spun(a, turn):
    """Turned around the axis of a planet."""
    c, s = math.cos(turn), math.sin(turn)
    return (a[0] * c - a[1] * s, a[0] * s + a[1] * c, a[2])


class Space:
    def __init__(self, places):
        self.up = [p['over'] for p in places]
        self.at = [tuple(p['at']) for p in places]
        self.size = [p['size'] for p in places]
        self.solid = [p['shape'] in ('globe', 'ball') for p in places]
        self.kids = [[] for _ in places]
        self.radius, self.line = [], []
        for i, o in enumerate(self.up):
            self.radius.append(self.size[i] * self.radius[o] if o >= 0 else 1.0)
            self.line.append([i] + (self.line[o] if o >= 0 else []))  # the place, the one around it, … the universe
            if o >= 0:
                self.kids[o].append(i)
        self.focus, self.cam = 0, (-2.2, 0.0, 0.9)

    def meet(self, i, j):
        """The smallest place around both."""
        mine = set(self.line[i])
        return next(k for k in self.line[j] if k in mine)

    def offset(self, i, top):
        """The middle of a place, seen from the middle of a place around it."""
        o = (0.0, 0.0, 0.0)
        while i != top:
            o = add(o, self.at[i], self.radius[self.up[i]])
            i = self.up[i]
        return o

    def seen(self, i):
        """From the camera to the middle of a place."""
        top = self.meet(self.focus, i)
        here = add(self.offset(self.focus, top), self.cam, self.radius[self.focus])
        return add(self.offset(i, top), here, -1)

    def put(self, i, v):
        """The camera at `v` (in the radius of place `i`, from its middle)."""
        self.focus, self.cam = i, v
        self.settle()

    def settle(self):
        """The camera belongs to the smallest place around it."""
        while self.up[self.focus] >= 0 and length(self.cam) > OUT:
            f = self.focus
            self.focus, self.cam = self.up[f], add(self.at[f], self.cam, self.size[f])
        going = True
        while going:
            going = False
            for k in self.kids[self.focus]:
                v = mul(add(self.cam, self.at[k], -1), 1 / self.size[k])
                if length(v) < IN:
                    self.focus, self.cam, going = k, v, True
                    break

    def move(self, d):
        self.cam = add(self.cam, d, 1 / self.radius[self.focus])
        self.settle()
        self.above_ground()

    def world(self):
        """The planet the camera is at, if any."""
        return self.world_of(self.focus)

    def world_of(self, i):
        return next((k for k in self.line[i] if self.solid[k]), None)

    def above_ground(self, least=1.0008):
        """Nobody flies into the ground."""
        i = self.world()
        if i is None:
            return
        v = mul(self.seen(i), -1 / self.radius[i])
        n = length(v)
        if n < least:
            self.put(i, mul(unit(v), least))

    def near(self):
        """How far the next thing is: this sets how fast one flies."""
        best = None
        for i in {self.focus, *self.kids[self.focus], *self.line[self.focus][1:2], *(self.kids[self.line[self.focus][1]] if len(self.line[self.focus]) > 1 else [])}:
            d = length(self.seen(i))
            d = max(d - self.radius[i], self.radius[i] * 1e-5) if self.solid[i] else max(d, self.radius[i] * 0.05)
            best = d if best is None else min(best, d)
        return best

    def hidden(self, i, by):
        """Whether a planet stands between the camera and a place."""
        c, to, r = self.seen(by), self.seen(i), self.radius[by]
        return behind(to, c, r)


def behind(to, ball, r):
    """Whether the point `to` is hidden by a ball, all seen from the camera."""
    far = length(to)
    way = unit(to)
    along = dot(ball, way)
    if along <= 0 or far <= along - r:
        return False
    off = length(add(ball, way, -along))
    if off >= r * 0.999:
        return False
    return far > along - math.sqrt(r * r - off * off) + r * 1e-3


class Flight:
    """From where the camera is to a view of a place: out until both are in sight, then in. The distance shrinks by the same
    share each moment, so a flight from the edge of the universe to a town takes seconds."""

    def __init__(self, space, to, end, look):
        self.s, self.to, self.end, self.look0 = space, to, end, look
        self.t, self.legs = 0.0, []
        a = space.focus
        top = space.meet(a, to)
        here = mul(space.seen(to), -1.0)  # the camera from the target
        goal = mul(end, space.radius[to])
        if top not in (a, to):
            apart = length(add(space.offset(a, top), space.offset(to, top), -1))
            r = space.radius[a]
            far = max(length(space.cam) * r, apart)
            self.legs.append((a, mul(space.cam, r), mul(unit(space.cam), far)))
            here = add(add(space.offset(a, top), mul(unit(space.cam), far)), space.offset(to, top), -1)
        self.legs.append((to, here, goal))
        self.times = [0.8 + 0.42 * abs(math.log(max(length(b), 1e-300) / max(length(a), 1e-300))) + 1.2 * math.acos(max(-1.0, min(1.0, dot(unit(a), unit(b))))) / math.pi for _, a, b in self.legs]
        most = sum(self.times)
        if most > 9:  # nobody wants to wait longer
            self.times = [x * 9 / most for x in self.times]
        self.whole = sum(self.times)

    def step(self, seconds):
        """Moves the camera. Returns (where to look, whether it has arrived)."""
        self.t = min(self.whole, self.t + seconds)
        t, k = self.t, 0
        while k < len(self.legs) - 1 and t > self.times[k]:
            t -= self.times[k]
            k += 1
        i, a, b = self.legs[k]
        x = smooth(0, 1, t / self.times[k])
        far = math.exp(math.log(max(length(a), 1e-300)) * (1 - x) + math.log(max(length(b), 1e-300)) * x)
        self.s.put(i, mul(slerp(unit(a), unit(b), x), far / self.s.radius[i]))
        self.s.above_ground()
        return slerp(self.look0, unit(self.s.seen(self.to), self.look0), smooth(0, 0.35, self.t / self.whole)), self.t >= self.whole
