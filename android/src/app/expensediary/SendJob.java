package app.expensediary;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.PersistableBundle;
import java.util.UUID;

/** Sends one message. Without internet the phone keeps it and tries again, also after a restart. A repeat is harmless: the site counts it once. */
public class SendJob extends JobService {
    static void add(Context c, String text, String sender) {
        PersistableBundle b = new PersistableBundle(); b.putString("text", text); b.putString("sender", sender);
        JobInfo job = new JobInfo.Builder(UUID.randomUUID().hashCode(), new ComponentName(c, SendJob.class)).setExtras(b)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).setPersisted(true).build();
        c.getSystemService(JobScheduler.class).schedule(job);
    }

    @Override public boolean onStartJob(JobParameters p) {
        String key = Diary.key(this);
        if (key == null) return false;
        new Thread(() -> {
            boolean again;
            try {
                int status = Diary.send(key, p.getExtras().getString("text"), p.getExtras().getString("sender")).status;
                // 401 means the key was turned off in Settings on the website.
                if (status == 401 && key.equals(Diary.key(this))) Diary.turnOff(this);
                again = status == 429 || status >= 500;
            } catch (Exception e) { again = true; }
            jobFinished(p, again);
        }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return true; }
}
