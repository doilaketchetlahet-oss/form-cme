"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardSeriesPoint } from "@/lib/dashboard";

export function DashboardCharts({ data }: { data: DashboardSeriesPoint[] }) {
  return (
    <div className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="dashReg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="dashCheckin" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity={0.32} />
              <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            width={28}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(value, name) => [
              `${Number(value ?? 0).toLocaleString("vi-VN")} lượt`,
              name === "checkins" ? "Check-in" : "Đăng ký",
            ]}
            labelFormatter={(label) => `Ngày ${label}`}
          />
          <Area
            type="monotone"
            dataKey="registrations"
            name="registrations"
            stroke="#0ea5e9"
            strokeWidth={2}
            fill="url(#dashReg)"
          />
          <Area
            type="monotone"
            dataKey="checkins"
            name="checkins"
            stroke="#10b981"
            strokeWidth={2}
            fill="url(#dashCheckin)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
