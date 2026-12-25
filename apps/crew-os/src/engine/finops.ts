import { randomUUID } from "node:crypto";
import type {
  CircuitBreakerEvent,
  CrewState,
  Department,
  DigitalAgent,
  FinOpsAgentRow,
  FinOpsDepartmentRow,
  FinOpsMissionRow,
  FinOpsSummary,
  Mission,
} from "../shared/types.js";

export const BLENDED_HUMAN_HOURLY_RATE_USD = 95;

const DEPARTMENTS: readonly Department[] = [
  "Support",
  "Revenue Ops",
  "Finance",
  "Engineering",
  "Procurement",
];

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export interface CircuitBreakerCheckInput {
  agent: DigitalAgent;
  mission: Mission;
  nextStepCostUsd: number;
  projectedStepCount: number;
  timestamp?: string;
}

export interface CircuitBreakerCheckResult {
  triggered: boolean;
  event?: CircuitBreakerEvent;
}

export function evaluateCircuitBreaker(
  input: CircuitBreakerCheckInput
): CircuitBreakerCheckResult {
  const { agent, mission, nextStepCostUsd, projectedStepCount } = input;
  const timestamp = input.timestamp ?? new Date().toISOString();
  const projectedDailySpend = round2(agent.dailySpendUsd + nextStepCostUsd);

  if (projectedDailySpend > agent.dailyBudgetUsd) {
    return {
      triggered: true,
      event: {
        id: `cb-${randomUUID().slice(0, 8)}`,
        agentId: agent.id,
        agentName: agent.name,
        missionId: mission.id,
        missionCode: mission.code,
        triggerType: "daily_budget_exceeded",
        observedValue: projectedDailySpend,
        thresholdValue: agent.dailyBudgetUsd,
        actionTaken: "suspended_agent",
        message: `Circuit breaker halted ${mission.code}: projected daily spend $${projectedDailySpend.toFixed(2)} exceeds ${agent.name}'s $${agent.dailyBudgetUsd.toFixed(2)} cap.`,
        timestamp,
      },
    };
  }

  if (projectedStepCount > agent.maxStepsPerMission) {
    return {
      triggered: true,
      event: {
        id: `cb-${randomUUID().slice(0, 8)}`,
        agentId: agent.id,
        agentName: agent.name,
        missionId: mission.id,
        missionCode: mission.code,
        triggerType: "max_steps_exceeded",
        observedValue: projectedStepCount,
        thresholdValue: agent.maxStepsPerMission,
        actionTaken: "halted_mission",
        message: `Circuit breaker halted ${mission.code}: loop reached ${projectedStepCount} steps (limit ${agent.maxStepsPerMission}).`,
        timestamp,
      },
    };
  }

  return { triggered: false };
}

export function computeFinOpsSummary(state: CrewState): FinOpsSummary {
  const byDepartment: FinOpsDepartmentRow[] = [];

  for (const department of DEPARTMENTS) {
    const deptAgents = state.agents.filter((a) => a.department === department);
    if (deptAgents.length === 0) continue;

    const deptMissions = state.missions.filter((m) => m.department === department);
    const totalSpendUsd = round2(
      deptAgents.reduce((acc, a) => acc + a.dailySpendUsd, 0)
    );
    const dailyBudgetUsd = round2(
      deptAgents.reduce((acc, a) => acc + a.dailyBudgetUsd, 0)
    );
    const humanHoursSaved = round2(
      deptMissions
        .filter((m) => m.status === "completed")
        .reduce((acc, m) => acc + m.estimatedHumanHours, 0)
    );
    const estimatedSavingsUsd = round2(
      humanHoursSaved * BLENDED_HUMAN_HOURLY_RATE_USD
    );
    const roiMultiple =
      totalSpendUsd > 0 ? round2(estimatedSavingsUsd / totalSpendUsd) : 0;

    byDepartment.push({
      department,
      agentCount: deptAgents.length,
      totalSpendUsd,
      dailyBudgetUsd,
      utilizationPct:
        dailyBudgetUsd > 0
          ? round2((totalSpendUsd / dailyBudgetUsd) * 100)
          : 0,
      humanHoursSaved,
      estimatedSavingsUsd,
      roiMultiple,
    });
  }

  const byAgent: FinOpsAgentRow[] = state.agents.map((agent) => {
    const agentMissions = state.missions.filter((m) => m.agentId === agent.id);
    const completed = agentMissions.filter((m) => m.status === "completed");
    const humanHoursSaved = round2(
      completed.reduce((acc, m) => acc + m.estimatedHumanHours, 0)
    );
    const estimatedValue = humanHoursSaved * BLENDED_HUMAN_HOURLY_RATE_USD;
    const roiMultiple =
      agent.dailySpendUsd > 0
        ? round2(estimatedValue / agent.dailySpendUsd)
        : 0;

    return {
      agentId: agent.id,
      agentName: agent.name,
      department: agent.department,
      status: agent.status,
      dailySpendUsd: round2(agent.dailySpendUsd),
      dailyBudgetUsd: round2(agent.dailyBudgetUsd),
      utilizationPct:
        agent.dailyBudgetUsd > 0
          ? round2((agent.dailySpendUsd / agent.dailyBudgetUsd) * 100)
          : 0,
      missionsCompleted: completed.length,
      humanHoursSaved,
      roiMultiple,
    };
  });

  const byMission: FinOpsMissionRow[] = state.missions.map((mission) => {
    const agent = state.agents.find((a) => a.id === mission.agentId);
    const hours = mission.status === "completed" ? mission.estimatedHumanHours : 0;
    const estimatedValueUsd = round2(hours * BLENDED_HUMAN_HOURLY_RATE_USD);
    const costUsd = round2(mission.totalCostUsd);
    const roiMultiple = costUsd > 0 ? round2(estimatedValueUsd / costUsd) : 0;

    return {
      missionId: mission.id,
      missionCode: mission.code,
      title: mission.title,
      department: mission.department,
      agentName: agent?.name ?? "Unassigned",
      status: mission.status,
      costUsd,
      humanHoursSaved: round2(hours),
      estimatedValueUsd,
      roiMultiple,
    };
  });

  const totalSpendUsd = round2(
    state.agents.reduce((acc, a) => acc + a.dailySpendUsd, 0)
  );
  const totalDailyBudgetUsd = round2(
    state.agents.reduce((acc, a) => acc + a.dailyBudgetUsd, 0)
  );
  const totalHumanHoursSaved = round2(
    byDepartment.reduce((acc, d) => acc + d.humanHoursSaved, 0)
  );
  const totalEstimatedSavingsUsd = round2(
    totalHumanHoursSaved * BLENDED_HUMAN_HOURLY_RATE_USD
  );
  const overallRoiMultiple =
    totalSpendUsd > 0 ? round2(totalEstimatedSavingsUsd / totalSpendUsd) : 0;

  return {
    totalSpendUsd,
    totalDailyBudgetUsd,
    overallUtilizationPct:
      totalDailyBudgetUsd > 0
        ? round2((totalSpendUsd / totalDailyBudgetUsd) * 100)
        : 0,
    totalHumanHoursSaved,
    blendedHourlyRateUsd: BLENDED_HUMAN_HOURLY_RATE_USD,
    totalEstimatedSavingsUsd,
    overallRoiMultiple,
    circuitBreakerCount: state.circuitBreakers.length,
    byDepartment,
    byAgent,
    byMission,
    circuitBreakers: state.circuitBreakers,
  };
}
