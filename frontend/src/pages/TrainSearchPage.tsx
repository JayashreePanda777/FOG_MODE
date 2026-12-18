import { TrainSearchPlanner } from '../components/TrainSearchPlanner';

export function TrainSearchPage() {
  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A]">
          Search Trains & Plan Connecting Journey
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Search any train by number or name, check scheduled & delayed arrival times, travel duration, and arrival distance, and validate connecting trains.
        </p>
      </div>
      <TrainSearchPlanner />
    </div>
  );
}
