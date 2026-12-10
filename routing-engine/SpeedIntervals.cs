namespace SafeRoute.Core;

// Each node holds a sum. Convert the inclusive range sum to a mean on return.
public sealed class SpeedIntervals
{
    private readonly double[] sums;
    private readonly int leaves;
    public int Count { get; }
    public SpeedIntervals(IReadOnlyList<double> speeds)
    {
        Count=speeds.Count;
        leaves=1;
        while (leaves<Count) leaves*=2;
        sums=new double[leaves*2];
        for (int i=0;i<Count;i++) sums[leaves+i]=speeds[i];
        for (int i=leaves-1;i>0;i--) sums[i]=sums[2*i]+sums[2*i+1];
    }
    public double Mean(int first,int last)
    {
        if (first<0 || last<first || last>=Count) throw new ArgumentException("Choose an interval inside the series.");
        double sum=0;
        int left=first+leaves,right=last+leaves;
        while (left<=right) {
            if ((left&1)==1) sum+=sums[left++];
            if ((right&1)==0) sum+=sums[right--];
            left/=2; right/=2;
        }
        return sum/(last-first+1);
    }
}
