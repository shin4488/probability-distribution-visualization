import { describe, expect, it } from 'vitest';
import { DISTRIBUTIONS, getDistribution } from './distributions';
import { buildDensityPoints, buildHistogram, densityAxisMax } from './sampling';
import type { DistributionDef, ParamValues } from './types';

describe('標本ヒストグラム', () => {
  it('連続分布では密度として集計し、理論曲線と同じ縦軸で面積がほぼ1になる', () => {
    const normal = getDistribution('normal');
    // N(60, 10²)の描画範囲は平均±4σ(20〜100)で、確率の99.99%以上が入る
    const { bins } = buildHistogram(normal, { mu: 60, sigma: 10 }, 10000, 1);
    const binWidth = bins[1].center - bins[0].center;
    const area = bins.reduce((sum, bin) => sum + bin.height * binWidth, 0);
    expect(area).toBeGreaterThan(0.99);
    expect(area).toBeLessThanOrEqual(1.000001);
  });

  it('離散分布では整数ごとの相対度数にし、合計が1になる', () => {
    const binomial = getDistribution('binomial');
    const { bins } = buildHistogram(binomial, { n: 20, p: 0.3 }, 1000, 1);
    expect(bins.map((bin) => bin.center)).toEqual(Array.from({ length: 21 }, (_, k) => k));
    expect(bins.reduce((sum, bin) => sum + bin.height, 0)).toBeCloseTo(1, 10);
  });

  it('同じシードなら同じ標本になり、シードを変えると標本が変わる', () => {
    const poisson = getDistribution('poisson');
    const first = buildHistogram(poisson, { lambda: 4 }, 1000, 42);
    expect(buildHistogram(poisson, { lambda: 4 }, 1000, 42)).toEqual(first);
    expect(buildHistogram(poisson, { lambda: 4 }, 1000, 43)).not.toEqual(first);
  });
});

describe('理論曲線の点列', () => {
  it('端点で密度が発散するベータ分布でも、端点の値は0に落ちず有限の大きな値になる', () => {
    const beta = getDistribution('beta');
    const points = buildDensityPoints(beta, { alpha: 0.5, beta: 0.5 });
    const first = points[0];
    const last = points[points.length - 1];
    expect(first.x).toBe(0);
    expect(last.x).toBe(1);
    expect(points.every((point) => Number.isFinite(point.y))).toBe(true);
    // Beta(0.5, 0.5)はU字型なので、端点は内側の隣の点より高い
    expect(first.y).toBeGreaterThan(points[1].y);
    expect(last.y).toBeGreaterThan(points[points.length - 2].y);
  });
});

describe('グラフのy軸の上限', () => {
  it('端点で密度が発散する連続分布では、発散した端点ではなく山の本体に合わせた上限になる', () => {
    const beta = getDistribution('beta');
    const points = buildDensityPoints(beta, { alpha: 0.5, beta: 0.5 });
    // Beta(0.5, 0.5)の密度は 1/(π√(x(1-x)))。
    // 0から1を200等分した201点を小さい順に並べると、98%の位置(197番目)はx=0.01またはx=0.99の点で、上限はその密度の1.5倍
    const expected = 1.5 / (Math.PI * Math.sqrt(0.01 * 0.99));
    const axisMax = densityAxisMax(beta, points);
    expect(axisMax).toBeCloseTo(expected, 10);
    expect(axisMax).toBeLessThan(points[0].y);
  });

  it('発散しない連続分布では上限を指定しない', () => {
    const cases: { def: DistributionDef; params: ParamValues }[] = [
      { def: getDistribution('normal'), params: { mu: 60, sigma: 10 } },
      { def: getDistribution('beta'), params: { alpha: 2, beta: 5 } },
    ];
    for (const { def, params } of cases) {
      expect(densityAxisMax(def, buildDensityPoints(def, params))).toBeUndefined();
    }
  });

  it('離散分布では、1つの値に確率が集中していても上限を指定しない', () => {
    const binomial = getDistribution('binomial');
    // p=0ではk=0、p=1ではk=nだけが確率1で、残りの値はすべて確率0になる
    for (const n of [49, 50, 100]) {
      for (const p of [0, 1]) {
        const points = buildDensityPoints(binomial, { n, p });
        expect(Math.max(...points.map((point) => point.y))).toBe(1);
        expect(densityAxisMax(binomial, points)).toBeUndefined();
      }
    }
  });

  it('どの分布でも、パラメータの初期値と上下の端の値で上限が0以下にならない', () => {
    // 上限が0以下だとy軸の範囲がなくなり、グラフに何も描かれない
    for (const def of DISTRIBUTIONS) {
      let combinations: ParamValues[] = [{}];
      for (const param of def.params) {
        combinations = combinations.flatMap((params) =>
          [param.min, param.defaultValue, param.max].map((value) => ({
            ...params,
            [param.key]: value,
          })),
        );
      }
      for (const params of combinations) {
        const axisMax = densityAxisMax(def, buildDensityPoints(def, params));
        if (axisMax !== undefined) {
          expect(axisMax, `${def.id} ${JSON.stringify(params)}`).toBeGreaterThan(0);
        }
      }
    }
  });
});
