namespace SafeRoute.Core;

// Binary min-heap: insert and extract-min are O(log n).
public sealed class MinHeap<T>
{
    private readonly List<(T Item, double Priority, long Order)> items = [];
    private long sequence;
    public int Count => items.Count;
    private bool Less(int a, int b) => items[a].Priority < items[b].Priority ||
        (items[a].Priority == items[b].Priority && items[a].Order < items[b].Order);
    private void Swap(int a, int b) => (items[a], items[b]) = (items[b], items[a]);
    public void Push(T item, double priority)
    {
        if (!double.IsFinite(priority)) throw new ArgumentException("Priority must be finite.");
        items.Add((item, priority, sequence++));
        var i = items.Count - 1;
        while (i > 0)
        {
            var parent = (i - 1) / 2;
            if (!Less(i, parent)) break;
            Swap(i, parent); i = parent;
        }
    }
    public T Pop()
    {
        if (Count == 0) throw new InvalidOperationException("Heap is empty.");
        var result = items[0].Item;
        items[0] = items[^1]; items.RemoveAt(items.Count - 1);
        var i = 0;
        while (2 * i + 1 < Count)
        {
            var child = 2 * i + 1;
            if (child + 1 < Count && Less(child + 1, child)) child++;
            if (!Less(child, i)) break;
            Swap(child, i); i = child;
        }
        return result;
    }
}
