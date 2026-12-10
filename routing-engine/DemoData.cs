namespace SafeRoute.Core;

public static class DemoData
{
    // Fictional network near Lahore coordinates; these are not actual road connections or hospital capacities.
    public static readonly RoadNode[] Nodes = [
        new("depot",31.55,74.34), new("junction",31.55,74.35), new("incident",31.56,74.35),
        new("hospital-east",31.56,74.36), new("hospital-west",31.56,74.34), new("isolated",31.58,74.38)];
    public static readonly RoadEdge[] Edges = [
        new("depot","junction",1.2,36), new("junction","incident",1.5,30),
        new("depot","incident",3,20), new("incident","hospital-east",1.2,36),
        new("incident","hospital-west",1.2,24), new("hospital-west","depot",1.5,30)];
    public static readonly Ambulance[] Ambulances = [new("AMB-01","depot",true), new("AMB-02","hospital-west",false)];
    public static readonly Hospital[] Hospitals = [
        new("H-01","Demo East Hospital","hospital-east",0,true),
        new("H-02","Demo West Hospital","hospital-west",4,true)];
    public static RoadGraph Graph() => new(Nodes, Edges);
}
