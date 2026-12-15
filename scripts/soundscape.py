"""Rebuild original Poros stereo ambience with numpy, scipy and lameenc."""
from pathlib import Path
import numpy as np
import lameenc
from scipy.signal import butter, sosfilt

rng = np.random.default_rng(782)
sr = 24000
out = Path('public/audio')
out.mkdir(exist_ok=True, parents=True)


def timeline(seconds):
    return np.arange(round(sr*seconds)) / sr


def noise(t, lo, hi, order=2):
    band = butter(order, [lo, hi], fs=sr, btype='band', output='sos')
    y = sosfilt(band, rng.standard_normal(len(t)))
    return y/y.std()


def swell(t, start, rise, decay):
    u = (t-start)
    return np.exp(-np.square(u/np.where(u < 0, rise, decay)))


def drift(t, freq):
    return np.interp(t, np.arange(0, t[-1]+2/freq, 1/freq),
                     rng.uniform(-1, 1, len(np.arange(0, t[-1]+2/freq, 1/freq))))


def save(name, samples):
    y = np.stack(samples, axis=1)
    y = np.tanh(.59*y/max(.001, y.std()*4.0))
    edge = int(.08*sr)
    y[:edge] *= np.linspace(0, 1, edge)[:, None]
    y[-edge:] *= np.linspace(1, 0, edge)[:, None]
    enc = lameenc.Encoder()
    enc.set_bit_rate(96)
    enc.set_channels(2)
    enc.set_in_sample_rate(sr)
    enc.set_quality(2)
    (out/(name+'.mp3')).write_bytes(enc.encode((y*31800).astype('<i2').tobytes())+enc.flush())
    print(name, len(y)/sr, 'peak', round(np.max(np.abs(y)),2), flush=True)


# Offshore swell, overlapping near breakers, receding wash and separate foam on each shore.
def beach():
    t = timeline(83)
    output = []
    crests = []
    start = -3
    while start < 89:
        crests.append((start, rng.uniform(.65, 1.25), rng.uniform(-.65,.65), rng.uniform(.65,1.25)))
        start += rng.uniform(4.9,9.6)
    shared = noise(t,55,205)
    for side in [-1,1]:
        water = np.zeros_like(t)
        foam = np.zeros_like(t)
        crash = np.zeros_like(t)
        for start, intensity, offset, pace in crests:
            a = start+side*offset
            water += intensity*swell(t, a-.35, 1.9*pace, 2.55*pace)
            crash += intensity*swell(t,a,.45*pace,1.42*pace)
            foam += intensity*swell(t,a+.63,.85*pace,2.9*pace)
        y = (.2+water)*(.55*shared+.46*noise(t,70,300))
        y += (.24+.37*water+.72*crash)*noise(t,160,790)*(1+.1*drift(t,6))
        y += (.12+.6*foam+.17*crash)*noise(t,460,2450)*(1+.15*drift(t,9)+.045*drift(t,40))
        y += (.045+.24*foam)*noise(t,1850,6500)*(1+.32*drift(t,5)+.13*drift(t,27))
        output.append(y)
    save('tide',output)


def other():
    t=timeline(37)
    save('breeze',[(.62+.28*drift(t,.36)+.16*drift(t,.8))*(noise(t,80,410)+.35*noise(t,350,1750)) for _ in range(2)])
    t=timeline(19)
    save('palms',[noise(t,1050,5000)*(.5+.29*drift(t,.8)+.13*drift(t,2))*(1+.5*drift(t,16)+.23*drift(t,74)) for _ in range(2)])
    t=timeline(23)
    sounds=[]
    for _ in range(2):
        y=.02*noise(t,1200,4000)
        for f in [3100,4210,4970,2850]:
            trills=(np.sin(2*np.pi*t*rng.uniform(15,28))+1)**3
            y += .08*np.sin(2*np.pi*t*f+np.sin(275*t))*trills*np.maximum(0,drift(t,1.6))**2
        sounds.append(y)
    save('evening',sounds)
    t=timeline(5)
    gull = np.zeros_like(t)
    for a,f,d in [(.6,864,.76),(1.65,930,.52),(2.44,839,.45)]:
        u=(t-a)/d
        phase=2*np.pi*np.cumsum(f*(.63+.55*swell(u,.35,.24,.6)+.01*np.sin(61*t)+.008*drift(t,90)))/sr
        gull += (np.sin(phase)+.59*np.sin(phase*2.003)+.13*np.sin(phase*3.02)+.12*noise(t,850,1950))*swell(u,.45,.3,.36)
    save('gulls',[gull+.23*np.roll(gull,1102),.8*np.roll(gull,17)+.32*np.roll(gull,1470)])
    t=timeline(8)
    sounds=[]
    for side in [0,1]:
        y=0*t
        for a,f in [(1.1,260),(4.3,185),(5.65,330)]:
            p = 2*np.pi*np.cumsum(f*(1+.26*swell(t,a,.24,.11)+.05*drift(t,65)))/sr
            y += (.36*np.sin(p)+.19*np.sin(p*2.12)+.33*noise(t,190,460))*swell(t,a,.2,.29)*(1+.82*drift(t,32))
        y+=noise(t,150,1100)*(.35*swell(t,2.5,.5,.85)+.22*swell(t,6.3,.44,.64))
        for a in rng.uniform(2.2,3.6,30):
            y += .16*np.sin(2*np.pi*rng.uniform(440,930)*(t+.006*np.sin(35*t)))*swell(t,a,.01,.026)
        sounds.append(y)
    save('hull',sounds)
    t=timeline(11)
    sounds=[]
    for side in [0,1]:
        y=noise(t,95,590)*(.12+.065*drift(t,1.2))
        for a in [1.55,2.73,7.3]:
            for f,v in [(810,.23),(1685,.15),(2483,.08),(3170,.028)]:
                y+=v*np.sin(2*np.pi*(f+side*.4)*t)*swell(t,a,.013,.77)
        sounds.append(y)
    save('harbor',sounds)


if __name__ == '__main__':
    other()
    beach()
